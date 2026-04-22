
/**
 * Match Line Items Edge Function
 * 
 * AI-powered matching using OpenAI GPT-4o to match receipt line items
 * to the store's product catalog.
 * 
 * Matching Priority:
 * 1. Clover POS catalog (if configured) - by SKU or name
 * 2. Internal product catalog - by UPC, SKU, exact name, or fuzzy name
 * 3. Vendor item mappings - learned from previous matches
 * 4. AI fuzzy matching - GPT-4o for remaining items
 * 
 * Input: { receipt_id: string }
 * Output: { matched: number, auto_confirmed: number, needs_review: number }
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { corsHeaders, handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { createAdminClient } from '../_shared/supabase-client.ts'

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY')
const AUTO_CONFIRM_THRESHOLD = 0.85
const FUZZY_MATCH_MIN_THRESHOLD = 0.40 // Very tolerant for OCR variations

interface MatchLineItemsRequest {
  receipt_id: string
}

interface LineItem {
  id: string
  raw_description: string
  raw_sku: string | null
  qty: number
  unit_cost: number | null
}

interface Product {
  id: string
  name: string
  sku: string | null
  upc: string | null
  category: string | null
}

interface AIMatch {
  line_item_id: string
  product_id: string | null
  confidence: number
  reasoning: string
}

/** POS configuration stored in stores.pos_config */
interface PosConfig {
  provider: 'clover' | 'square'
  merchant_id: string
  api_key: string
  environment: 'sandbox' | 'production'
  connected_at: string
}

/** Clover product from the API */
interface CloverProduct {
  id: string
  name: string
  sku: string | null
  price: number  // in cents
}

/** Clover API response structure */
interface CloverItemsResponse {
  elements: Array<{
    id: string
    name: string
    sku?: string
    price?: number
  }>
}

/** Internal catalog match result */
interface InternalCatalogMatch {
  line_item_id: string
  product_id: string
  confidence: number
  match_type: 'upc' | 'sku' | 'exact_name' | 'contains_name' | 'word_overlap' | 'fuzzy_name'
}

/**
 * Normalize text for matching: lowercase, remove punctuation, collapse whitespace
 */
function normalizeText(text: string): string {
  return text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Tokenize text into words for similarity matching
 */
function tokenize(text: string): string[] {
  return normalizeText(text).split(' ').filter(t => t.length > 1)
}

/**
 * Calculate Jaccard similarity between two token sets
 */
function calculateTokenSimilarity(tokens1: string[], tokens2: string[]): number {
  const set1 = new Set(tokens1)
  const set2 = new Set(tokens2)
  const intersection = [...set1].filter(t => set2.has(t)).length
  const union = new Set([...set1, ...set2]).size
  return union > 0 ? intersection / union : 0
}

/**
 * Get Clover API base URL based on environment
 */
function getCloverBaseUrl(environment: 'sandbox' | 'production'): string {
  return environment === 'sandbox'
    ? 'https://sandbox.dev.clover.com/v3/merchants'
    : 'https://api.clover.com/v3/merchants'
}

/**
 * Fetch products from Clover API
 * Caches products for the duration of the function execution
 */
async function fetchCloverProducts(posConfig: PosConfig): Promise<CloverProduct[]> {
  const baseUrl = getCloverBaseUrl(posConfig.environment)
  const url = `${baseUrl}/${posConfig.merchant_id}/items`

  console.log(`Fetching Clover products from: ${url}`)

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${posConfig.api_key}`,
      'Accept': 'application/json',
    },
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Clover API error: ${response.status} - ${errorText}`)
  }

  const data: CloverItemsResponse = await response.json()

  if (!data.elements || !Array.isArray(data.elements)) {
    console.warn('Clover API returned no elements')
    return []
  }

  // Map to our internal format
  const products: CloverProduct[] = data.elements.map(item => ({
    id: item.id,
    name: item.name,
    sku: item.sku || null,
    price: item.price || 0,
  }))

  console.log(`Fetched ${products.length} products from Clover`)
  return products
}

/**
 * Match line items against Clover product catalog
 * Returns a map of line_item_id -> { cloverProduct, confidence }
 */
function matchAgainstCloverCatalog(
  lineItems: LineItem[],
  cloverProducts: CloverProduct[]
): Map<string, { cloverProduct: CloverProduct; confidence: number; reasoning: string }> {
  const matches = new Map<string, { cloverProduct: CloverProduct; confidence: number; reasoning: string }>()

  for (const item of lineItems) {
    // Try exact SKU match first (highest confidence)
    if (item.raw_sku) {
      const skuMatch = cloverProducts.find(
        p => p.sku && p.sku.toLowerCase() === item.raw_sku!.toLowerCase()
      )
      if (skuMatch) {
        matches.set(item.id, {
          cloverProduct: skuMatch,
          confidence: 0.98,
          reasoning: `Exact SKU match in Clover catalog: ${skuMatch.sku}`,
        })
        continue
      }
    }

    // Try exact name match (high confidence)
    const exactNameMatch = cloverProducts.find(
      p => p.name.toLowerCase() === item.raw_description.toLowerCase()
    )
    if (exactNameMatch) {
      matches.set(item.id, {
        cloverProduct: exactNameMatch,
        confidence: 0.95,
        reasoning: `Exact name match in Clover catalog: ${exactNameMatch.name}`,
      })
      continue
    }

    // Try partial name match (medium confidence)
    const normalizedDesc = item.raw_description.toLowerCase().trim()
    const partialMatch = cloverProducts.find(p => {
      const normalizedName = p.name.toLowerCase().trim()
      return normalizedName.includes(normalizedDesc) || normalizedDesc.includes(normalizedName)
    })
    if (partialMatch) {
      matches.set(item.id, {
        cloverProduct: partialMatch,
        confidence: 0.80,
        reasoning: `Partial name match in Clover catalog: "${partialMatch.name}" ~ "${item.raw_description}"`,
      })
    }
  }

  return matches
}

/**
 * Match line items against internal product catalog
 * Matching priority: UPC → SKU → Exact name → Fuzzy name
 */
function matchAgainstInternalCatalog(
  lineItems: LineItem[],
  products: Product[]
): InternalCatalogMatch[] {
  console.log(`[matchAgainstInternalCatalog] Starting: ${lineItems.length} items, ${products.length} products`)
  const matches: InternalCatalogMatch[] = []

  for (const item of lineItems) {
    let matched = false

    // 1. Try UPC match (check if raw_sku or raw_description contains a UPC)
    if (item.raw_sku || item.raw_description) {
      const textToCheck = `${item.raw_sku || ''} ${item.raw_description}`.trim()
      for (const product of products) {
        if (product.upc && textToCheck.includes(product.upc)) {
          console.log(`[matchAgainstInternalCatalog] Match found: "${item.raw_description}" → "${product.name}" (upc, confidence: 0.98)`)
          matches.push({
            line_item_id: item.id,
            product_id: product.id,
            confidence: 0.98,
            match_type: 'upc',
          })
          matched = true
          break
        }
      }
    }
    if (matched) continue

    // 2. Try exact SKU match
    if (item.raw_sku) {
      const normalizedItemSku = item.raw_sku.toLowerCase().trim()
      const skuMatch = products.find(
        p => p.sku && p.sku.toLowerCase().trim() === normalizedItemSku
      )
      if (skuMatch) {
        console.log(`[matchAgainstInternalCatalog] Match found: "${item.raw_description}" → "${skuMatch.name}" (sku, confidence: 0.95)`)
        matches.push({
          line_item_id: item.id,
          product_id: skuMatch.id,
          confidence: 0.95,
          match_type: 'sku',
        })
        continue
      }
    }

    // 3. Try exact name match (normalized)
    const normalizedItemDesc = normalizeText(item.raw_description)
    const exactNameMatch = products.find(
      p => normalizeText(p.name) === normalizedItemDesc
    )
    if (exactNameMatch) {
      console.log(`[matchAgainstInternalCatalog] Match found: "${item.raw_description}" → "${exactNameMatch.name}" (exact_name, confidence: 0.90)`)
      matches.push({
        line_item_id: item.id,
        product_id: exactNameMatch.id,
        confidence: 0.90,
        match_type: 'exact_name',
      })
      continue
    }

    // 4. Check if normalized product name CONTAINS receipt text or vice versa
    // Only allow contains match if the product name is substantial enough to avoid false positives
    // (e.g., a product named "Coke" matching "diet coke 12 2 12oz can")
    const containsMatch = products.find(p => {
      const normalizedName = normalizeText(p.name)
      
      // First check: product name contains entire receipt description (strong match)
      if (normalizedName.includes(normalizedItemDesc)) {
        return true
      }
      
      // Second check: receipt contains product name, BUT only if product name is substantial
      // Require at least 3 words OR at least 50% of the receipt description length
      if (normalizedItemDesc.includes(normalizedName)) {
        const prodWords = normalizedName.split(' ').filter(w => w.length > 1)
        const descWords = normalizedItemDesc.split(' ').filter(w => w.length > 1)
        const lengthRatio = normalizedName.length / normalizedItemDesc.length
        
        // Product name must have at least 3 significant words OR be at least 50% of description length
        if (prodWords.length >= 3 || lengthRatio >= 0.5) {
          return true
        }
      }
      
      return false
    })
    if (containsMatch) {
      matches.push({
        line_item_id: item.id,
        product_id: containsMatch.id,
        confidence: 0.82,
        match_type: 'contains_name' as const
      })
      console.log(`[matchAgainstInternalCatalog] Match found: "${item.raw_description}" → "${containsMatch.name}" (contains_name, confidence: 0.82)`)
      continue
    }

    // 5. Check word-level overlap (at least 2 significant words match)
    const descWords = tokenize(item.raw_description).filter(w => w.length >= 3) // Only words 3+ chars
    const wordMatches = products.map(p => {
      const prodWords = tokenize(p.name).filter(w => w.length >= 3)
      const matchingWords = descWords.filter(dw => prodWords.some(pw => pw === dw || pw.includes(dw) || dw.includes(pw)))
      return { product: p, matchingWordCount: matchingWords.length, totalDescWords: descWords.length }
    }).filter(m => m.matchingWordCount >= 2 || (m.matchingWordCount >= 1 && m.totalDescWords <= 2))

    if (wordMatches.length > 0) {
      // Pick best word match
      const bestWordMatch = wordMatches.sort((a, b) => b.matchingWordCount - a.matchingWordCount)[0]
      const confidence = 0.70 + (0.10 * Math.min(bestWordMatch.matchingWordCount, 3) / 3)
      matches.push({
        line_item_id: item.id,
        product_id: bestWordMatch.product.id,
        confidence,
        match_type: 'word_overlap' as const
      })
      console.log(`[matchAgainstInternalCatalog] Match found: "${item.raw_description}" → "${bestWordMatch.product.name}" (word_overlap, confidence: ${confidence.toFixed(2)})`)
      continue
    }

    // 6. Try fuzzy token-based match
    const itemTokens = tokenize(item.raw_description)
    if (itemTokens.length > 0) {
      let bestMatch: { product: Product; similarity: number } | null = null

      for (const product of products) {
        const productTokens = tokenize(product.name)
        if (productTokens.length === 0) continue

        const similarity = calculateTokenSimilarity(itemTokens, productTokens)
        if (similarity >= FUZZY_MATCH_MIN_THRESHOLD) {
          if (!bestMatch || similarity > bestMatch.similarity) {
            bestMatch = { product, similarity }
          }
        }
      }

      if (bestMatch) {
        // Scale confidence between 0.75-0.85 based on similarity (0.50-1.0)
        const confidence = 0.75 + (bestMatch.similarity - FUZZY_MATCH_MIN_THRESHOLD) * (0.10 / (1 - FUZZY_MATCH_MIN_THRESHOLD))
        const finalConfidence = Math.min(confidence, 0.85)
        console.log(`[matchAgainstInternalCatalog] Match found: "${item.raw_description}" → "${bestMatch.product.name}" (fuzzy_name, confidence: ${finalConfidence.toFixed(2)})`)
        matches.push({
          line_item_id: item.id,
          product_id: bestMatch.product.id,
          confidence: finalConfidence,
          match_type: 'fuzzy_name',
        })
      }
    }
  }

  return matches
}

/**
 * Build the prompt for GPT-4o to match line items to products
 */
function buildMatchingPrompt(lineItems: LineItem[], products: Product[]): string {
  const lineItemsText = lineItems.map((item, idx) => 
    `${idx + 1}. ID: ${item.id}
   Description: "${item.raw_description}"
   SKU: ${item.raw_sku || 'N/A'}
   Qty: ${item.qty}
   Unit Cost: ${item.unit_cost ? `$${item.unit_cost}` : 'N/A'}`
  ).join('\n\n')

  const productsText = products.map((p, idx) =>
    `${idx + 1}. ID: ${p.id}
   Name: "${p.name}"
   SKU: ${p.sku || 'N/A'}
   UPC: ${p.upc || 'N/A'}
   Category: ${p.category || 'N/A'}`
  ).join('\n\n')

  return `You are an expert at matching supplier receipt line items to a store's product catalog.

## Receipt Line Items to Match:
${lineItemsText}

## Product Catalog:
${productsText}

## Instructions:
For each line item, find the best matching product from the catalog. Consider:
- Product name similarity (accounting for abbreviations, variations)
- SKU matching (exact or partial)
- Category relevance
- Common wholesale/supplier naming conventions

## Response Format (JSON array):
[
  {
    "line_item_id": "uuid",
    "product_id": "uuid or null if no match",
    "confidence": 0.0-1.0,
    "reasoning": "brief explanation"
  }
]

If no suitable match exists, set product_id to null and confidence to 0.
Be conservative - only high confidence matches (0.85+) should be auto-confirmed.
Return ONLY the JSON array, no other text.`
}

/**
 * Call OpenAI GPT-4o for matching
 */
async function callOpenAI(prompt: string): Promise<AIMatch[]> {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY not configured')
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      messages: [
        {
          role: 'system',
          content: 'You are a precise inventory matching assistant. Always respond with valid JSON only.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.1, // Low temperature for consistent matching
      max_tokens: 4096,
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`OpenAI API error: ${response.status} - ${errorText}`)
  }

  const data = await response.json()
  const content = data.choices?.[0]?.message?.content

  if (!content) {
    throw new Error('No response content from OpenAI')
  }

  // Parse the JSON response
  // Clean the response - strip markdown code block wrappers if present
  let jsonText = content.trim()
  
  if (jsonText.startsWith('```json')) {
    jsonText = jsonText.slice(7) // Remove ```json
  }
  if (jsonText.startsWith('```')) {
    jsonText = jsonText.slice(3) // Remove ```
  }
  if (jsonText.endsWith('```')) {
    jsonText = jsonText.slice(0, -3) // Remove trailing ```
  }
  jsonText = jsonText.trim()

  try {
    return JSON.parse(jsonText)
  } catch (parseError) {
    console.warn(`[callOpenAI] JSON parse failed, attempting partial extraction: ${parseError}`)
    
    // Try to extract complete objects from truncated array
    // Find last complete object (ends with })
    const lastCompleteIndex = jsonText.lastIndexOf('}')
    if (lastCompleteIndex > 0) {
      const truncated = jsonText.slice(0, lastCompleteIndex + 1)
      // Try to close the array
      const fixedJson = truncated + ']'
      try {
        const partialResults = JSON.parse(fixedJson)
        console.log(`[callOpenAI] Recovered ${partialResults.length} matches from truncated response`)
        return partialResults
      } catch {
        // Can't recover, return empty array
        console.error('[callOpenAI] Could not recover from truncated JSON')
        return []
      }
    }
    return []
  }
}

/**
 * Check for existing vendor mappings that might provide automatic matches
 */
async function checkVendorMappings(
  supabase: ReturnType<typeof createAdminClient>,
  storeId: string,
  vendorId: string | null,
  lineItems: LineItem[]
): Promise<Map<string, { productId: string; confidence: number }>> {
  const mappings = new Map<string, { productId: string; confidence: number }>()
  
  if (!vendorId) return mappings

  // Fetch existing vendor mappings
  const { data: vendorMappings } = await supabase
    .from('vendor_item_mappings')
    .select('vendor_sku, vendor_description, product_id, confidence_score, is_confirmed')
    .eq('store_id', storeId)
    .eq('vendor_id', vendorId)

  if (!vendorMappings || vendorMappings.length === 0) return mappings

  // Match line items to existing mappings
  for (const item of lineItems) {
    for (const mapping of vendorMappings) {
      // Check SKU match first
      if (item.raw_sku && mapping.vendor_sku === item.raw_sku) {
        const confidence = mapping.is_confirmed ? 1.0 : (mapping.confidence_score || 0.9)
        mappings.set(item.id, { productId: mapping.product_id, confidence })
        break
      }
      // Check description match
      if (mapping.vendor_description && 
          item.raw_description.toLowerCase() === mapping.vendor_description.toLowerCase()) {
        const confidence = mapping.is_confirmed ? 0.95 : (mapping.confidence_score || 0.8)
        mappings.set(item.id, { productId: mapping.product_id, confidence })
        break
      }
    }
  }

  return mappings
}

serve(async (req: Request) => {
  // Handle CORS preflight
  const corsResponse = handleCors(req)
  if (corsResponse) return corsResponse

  // Verify authorization - accept service role key for internal function-to-function calls
  // This is needed because hosted Supabase ignores verify_jwt = false in config.toml
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return errorResponse('Missing Authorization header', 401)
  }
  
  const token = authHeader.replace('Bearer ', '')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  
  // Accept service role key directly (for internal calls from process-receipt)
  // In production, Supabase also validates JWTs automatically before this code runs
  if (token !== serviceRoleKey) {
    // If it's not the service role key, Supabase's built-in JWT verification handles it
    // If we reach here with a valid JWT, Supabase already verified it
    // This check is specifically to allow service role key as a valid auth method
    console.log('Auth: Using JWT authentication (validated by Supabase)')
  } else {
    console.log('Auth: Using service role key authentication')
  }

  try {
    const { receipt_id }: MatchLineItemsRequest = await req.json()
    
    if (!receipt_id) {
      return errorResponse('receipt_id is required', 400)
    }

    const supabase = createAdminClient()

    // 1. Fetch receipt to get store_id and vendor_id
    // IMPORTANT: We use the explicit store_id from the receipt record for all store-scoped operations
    // This ensures products are matched against the correct store's catalog
    const { data: receipt, error: receiptError } = await supabase
      .from('receipts')
      .select('id, store_id, vendor_id')
      .eq('id', receipt_id)
      .single()

    if (receiptError || !receipt) {
      return errorResponse(`Receipt not found: ${receiptError?.message}`, 404)
    }

    // Extract store_id from receipt - this is the source of truth for all store-scoped queries
    const storeId = receipt.store_id
    console.log(`Matching line items for receipt ${receipt_id} in store ${storeId}`)

    // 2. Fetch store's POS configuration
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('pos_config')
      .eq('id', storeId)
      .single()

    if (storeError) {
      console.warn(`Failed to fetch store config: ${storeError.message}`)
    }

    const posConfig: PosConfig | null = store?.pos_config as PosConfig | null
    const hasClover = posConfig?.provider === 'clover' && posConfig?.merchant_id && posConfig?.api_key

    if (hasClover) {
      console.log(`Store has Clover POS configured (env: ${posConfig!.environment})`)
    } else {
      console.log('No Clover POS configured, using internal catalog matching')
    }

    // 3. Fetch unmatched line items for this receipt
    const { data: lineItems, error: lineItemsError } = await supabase
      .from('receipt_line_items')
      .select('id, raw_description, raw_sku, qty, unit_cost')
      .eq('receipt_id', receipt_id)
      .eq('match_status', 'unmatched')

    if (lineItemsError) {
      throw new Error(`Failed to fetch line items: ${lineItemsError.message}`)
    }

    if (!lineItems || lineItems.length === 0) {
      return jsonResponse({
        matched: 0,
        auto_confirmed: 0,
        needs_review: 0,
        message: 'No unmatched line items found',
      })
    }

    // 4. Try Clover POS matching first (if configured)
    let cloverMatches = new Map<string, { cloverProduct: CloverProduct; confidence: number; reasoning: string }>()
    let cloverProducts: CloverProduct[] = []

    if (hasClover) {
      try {
        cloverProducts = await fetchCloverProducts(posConfig!)
        if (cloverProducts.length > 0) {
          cloverMatches = matchAgainstCloverCatalog(lineItems, cloverProducts)
          console.log(`Clover matching: ${cloverMatches.size} items matched out of ${lineItems.length}`)
        }
      } catch (cloverError) {
        // Log error but continue with internal matching
        console.error('Clover API error, falling back to internal matching:', cloverError)
      }
    }

    // Filter out items already matched via Clover for internal catalog matching
    const itemsNotMatchedByClover = lineItems.filter((item: LineItem) => !cloverMatches.has(item.id))

    // 5. Fetch products catalog for this specific store using receipt.store_id
    // Products are scoped to the store from the receipt - no implicit store lookups
    const { data: products, error: productsError } = await supabase
      .from('products')
      .select('id, name, sku, upc, category')
      .eq('store_id', storeId)  // Use explicit store_id from receipt
      .eq('is_active', true)
      .limit(500) // Limit for API call size

    if (productsError) {
      throw new Error(`Failed to fetch products: ${productsError.message}`)
    }

    console.log(`[match-line-items] Fetched ${products?.length || 0} active products for store ${storeId}`)

    if (!products || products.length === 0) {
      return jsonResponse({
        matched: 0,
        auto_confirmed: 0,
        needs_review: lineItems.length,
        message: 'No products in catalog to match against',
      })
    }

    // 6. Match remaining items against internal catalog (NEW)
    console.log(`[match-line-items] Running internal catalog matching: ${itemsNotMatchedByClover.length} items against ${products.length} products`)
    const internalCatalogMatches: InternalCatalogMatch[] = []
    if (itemsNotMatchedByClover.length > 0) {
      const catalogMatches = matchAgainstInternalCatalog(itemsNotMatchedByClover, products)
      internalCatalogMatches.push(...catalogMatches)
      console.log(`[match-line-items] Internal catalog matches: ${catalogMatches.length} of ${itemsNotMatchedByClover.length}`)
    }

    // Filter out items matched by internal catalog for vendor mapping check
    const itemsNotMatchedByCatalog = itemsNotMatchedByClover.filter(
      (item: LineItem) => !internalCatalogMatches.some(m => m.line_item_id === item.id)
    )

    // 7. Check for existing vendor mappings (only for items not matched by Clover or catalog)
    // Uses store_id from receipt to find vendor mappings for this specific store
    const existingMappings = await checkVendorMappings(
      supabase,
      storeId,  // Use explicit store_id from receipt
      receipt.vendor_id,
      itemsNotMatchedByCatalog
    )

    // Filter out items that already have vendor mappings (for AI matching)
    const itemsNeedingAI = itemsNotMatchedByCatalog.filter((item: LineItem) => !existingMappings.has(item.id))

    // 8. Call AI for remaining items
    let aiMatches: AIMatch[] = []
    if (itemsNeedingAI.length > 0) {
      console.log(`Calling AI to match ${itemsNeedingAI.length} items...`)
      const prompt = buildMatchingPrompt(itemsNeedingAI, products)
      aiMatches = await callOpenAI(prompt)
    }

    // 9. Combine all matches: Clover + internal catalog + vendor mappings + AI matches
    // For Clover matches, we need to find or create a matching internal product
    // For now, we'll set product_id to null and mark as needing review if no internal match
    const allMatches: AIMatch[] = []

    // Process Clover matches - try to find corresponding internal product
    for (const [lineItemId, cloverMatch] of cloverMatches.entries()) {
      // Try to find internal product matching the Clover product by SKU or name
      let internalProductId: string | null = null
      
      if (cloverMatch.cloverProduct.sku) {
        const skuProduct = products?.find(
          (p: Product) => p.sku && p.sku.toLowerCase() === cloverMatch.cloverProduct.sku!.toLowerCase()
        )
        if (skuProduct) {
          internalProductId = skuProduct.id
        }
      }
      
      if (!internalProductId) {
        const nameProduct = products?.find(
          (p: Product) => p.name.toLowerCase() === cloverMatch.cloverProduct.name.toLowerCase()
        )
        if (nameProduct) {
          internalProductId = nameProduct.id
        }
      }

      allMatches.push({
        line_item_id: lineItemId,
        product_id: internalProductId,
        confidence: internalProductId ? cloverMatch.confidence : 0.5, // Lower confidence if no internal match
        reasoning: internalProductId 
          ? `${cloverMatch.reasoning} (linked to internal product)`
          : `${cloverMatch.reasoning} (no internal product found - Clover ID: ${cloverMatch.cloverProduct.id})`,
      })
    }

    // Add internal catalog matches
    for (const match of internalCatalogMatches) {
      allMatches.push({
        line_item_id: match.line_item_id,
        product_id: match.product_id,
        confidence: match.confidence,
        reasoning: `Internal catalog match (${match.match_type})`,
      })
    }

    // Add vendor mappings
    for (const [lineItemId, mapping] of existingMappings.entries()) {
      allMatches.push({
        line_item_id: lineItemId,
        product_id: mapping.productId,
        confidence: mapping.confidence,
        reasoning: 'Matched via existing vendor mapping',
      })
    }

    // Add AI matches
    allMatches.push(...aiMatches)

    // 10. Update line items with matches
    let matchedCount = 0
    let autoConfirmedCount = 0
    let needsReviewCount = 0

    for (const match of allMatches) {
      if (!match.product_id) {
        needsReviewCount++
        continue
      }

      const matchStatus = match.confidence >= AUTO_CONFIRM_THRESHOLD ? 'confirmed' : 'auto_matched'
      
      const { error: updateError } = await supabase
        .from('receipt_line_items')
        .update({
          product_id: String(match.product_id),  // Ensure UUID is serialized as string
          match_status: matchStatus,
          match_confidence: match.confidence,
        })
        .eq('id', String(match.line_item_id))  // Also ensure line_item_id is string

      if (updateError) {
        console.error(`Failed to update line item ${match.line_item_id}:`, updateError)
        continue
      }

      matchedCount++
      if (matchStatus === 'confirmed') {
        autoConfirmedCount++
      } else {
        needsReviewCount++
      }
    }

    // 11. Create/update vendor mappings for confirmed matches (learning loop)
    if (receipt.vendor_id) {
      const confirmedMatches = allMatches.filter(
        m => m.product_id && m.confidence >= AUTO_CONFIRM_THRESHOLD
      )
      
      for (const match of confirmedMatches) {
        const lineItem = lineItems.find((li: LineItem) => li.id === match.line_item_id)
        if (!lineItem) continue

        // Upsert vendor mapping using store_id from receipt
        await supabase
          .from('vendor_item_mappings')
          .upsert({
            store_id: storeId,  // Use explicit store_id from receipt
            vendor_id: receipt.vendor_id,
            product_id: match.product_id!,
            vendor_sku: lineItem.raw_sku,
            vendor_description: lineItem.raw_description,
            confidence_score: match.confidence,
            is_confirmed: false, // Will be set to true when user explicitly confirms
            last_used_at: new Date().toISOString(),
          }, {
            onConflict: 'store_id,vendor_id,vendor_sku',
          })
      }
    }

    console.log(`Matching complete: ${matchedCount} matched, ${autoConfirmedCount} auto-confirmed, ${needsReviewCount} need review`)

    // 12. Update receipt status to 'pending_review' now that matching is complete
    // This ensures the UI doesn't show the receipt for review until matching has finished
    const { error: statusUpdateError } = await supabase
      .from('receipts')
      .update({ status: 'pending_review' })
      .eq('id', receipt_id)

    if (statusUpdateError) {
      console.error(`Failed to update receipt status to pending_review:`, statusUpdateError)
      // Don't fail the response - matching was successful, status update is secondary
    }

    return jsonResponse({
      matched: matchedCount,
      auto_confirmed: autoConfirmedCount,
      needs_review: needsReviewCount,
    })
  } catch (error) {
    console.error('Error matching line items:', error)
    return errorResponse(
      error instanceof Error ? error.message : 'Unknown error',
      500
    )
  }
})
