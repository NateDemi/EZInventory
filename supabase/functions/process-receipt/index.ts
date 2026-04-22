/**
 * Process Receipt Edge Function
 * 
 * Processes uploaded receipt through OCR, extracts line items,
 * and triggers AI matching.
 * 
 * Input: { receipt_id: string }
 * Output: { success: boolean, line_items_count: number }
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { corsHeaders, handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { createAdminClient, getStorageSignedUrl } from '../_shared/supabase-client.ts'

// OCR provider credentials from environment
const VERYFI_CLIENT_ID = Deno.env.get('VERYFI_CLIENT_ID')
const VERYFI_CLIENT_SECRET = Deno.env.get('VERYFI_CLIENT_SECRET')
const VERYFI_USERNAME = Deno.env.get('VERYFI_USERNAME')
const VERYFI_API_KEY = Deno.env.get('VERYFI_API_KEY')

// Fallback to Nanonets if Veryfi not configured
const NANONETS_API_KEY = Deno.env.get('NANONETS_API_KEY')
const NANONETS_MODEL_ID = Deno.env.get('NANONETS_MODEL_ID')

interface ProcessReceiptRequest {
  receipt_id: string
}

interface OCRLineItem {
  description: string
  sku?: string
  quantity: number
  unit_price?: number
  total?: number
}

interface OCRResult {
  provider: string
  vendor_name?: string
  total_amount?: number
  receipt_date?: string
  line_items: OCRLineItem[]
  raw_response: unknown
}

/**
 * Call Veryfi OCR API to process receipt image
 */
async function callVeryfiOCR(imageUrl: string): Promise<OCRResult> {
  const response = await fetch('https://api.veryfi.com/api/v8/partner/documents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Client-Id': VERYFI_CLIENT_ID!,
      'Authorization': `apikey ${VERYFI_USERNAME}:${VERYFI_API_KEY}`,
    },
    body: JSON.stringify({
      file_url: imageUrl,
      auto_delete: false,
      boost_mode: 1,
      categories: ['Grocery', 'Supplies', 'Wholesale'],
    }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Veryfi API error: ${response.status} - ${errorText}`)
  }

  const data = await response.json()
  
  // Parse Veryfi response into our format
  const lineItems: OCRLineItem[] = (data.line_items || []).map((item: any) => ({
    description: item.description || item.text || '',
    sku: item.sku || item.product_code,
    quantity: item.quantity || 1,
    unit_price: item.price,
    total: item.total,
  }))

  return {
    provider: 'veryfi',
    vendor_name: data.vendor?.name,
    total_amount: data.total,
    receipt_date: data.date,
    line_items: lineItems,
    raw_response: data,
  }
}

/**
 * Call Nanonets OCR API as fallback
 */
async function callNanonetsOCR(imageUrl: string): Promise<OCRResult> {
  const response = await fetch(
    `https://app.nanonets.com/api/v2/OCR/Model/${NANONETS_MODEL_ID}/LabelUrls/`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${btoa(NANONETS_API_KEY + ':')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        urls: [imageUrl],
      }),
    }
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Nanonets API error: ${response.status} - ${errorText}`)
  }

  const data = await response.json()
  const predictions = data.result?.[0]?.prediction || []
  
  // Extract line items from Nanonets predictions
  // Nanonets returns labeled fields - we need to parse them into line items
  const lineItems: OCRLineItem[] = []
  let currentItem: Partial<OCRLineItem> = {}

  for (const pred of predictions) {
    switch (pred.label) {
      case 'item_description':
        if (currentItem.description) {
          lineItems.push({
            description: currentItem.description,
            sku: currentItem.sku,
            quantity: currentItem.quantity || 1,
            unit_price: currentItem.unit_price,
            total: currentItem.total,
          })
          currentItem = {}
        }
        currentItem.description = pred.ocr_text
        break
      case 'item_sku':
      case 'item_code':
        currentItem.sku = pred.ocr_text
        break
      case 'item_quantity':
        currentItem.quantity = parseFloat(pred.ocr_text) || 1
        break
      case 'item_price':
      case 'unit_price':
        currentItem.unit_price = parseFloat(pred.ocr_text.replace(/[^0-9.]/g, ''))
        break
      case 'item_total':
      case 'line_total':
        currentItem.total = parseFloat(pred.ocr_text.replace(/[^0-9.]/g, ''))
        break
    }
  }

  // Push last item
  if (currentItem.description) {
    lineItems.push({
      description: currentItem.description,
      sku: currentItem.sku,
      quantity: currentItem.quantity || 1,
      unit_price: currentItem.unit_price,
      total: currentItem.total,
    })
  }

  // Extract header fields
  let vendorName: string | undefined
  let totalAmount: number | undefined
  let receiptDate: string | undefined

  for (const pred of predictions) {
    if (pred.label === 'vendor_name' || pred.label === 'merchant_name') {
      vendorName = pred.ocr_text
    } else if (pred.label === 'total' || pred.label === 'grand_total') {
      totalAmount = parseFloat(pred.ocr_text.replace(/[^0-9.]/g, ''))
    } else if (pred.label === 'date' || pred.label === 'receipt_date') {
      receiptDate = pred.ocr_text
    }
  }

  return {
    provider: 'nanonets',
    vendor_name: vendorName,
    total_amount: totalAmount,
    receipt_date: receiptDate,
    line_items: lineItems,
    raw_response: data,
  }
}

/**
 * Process OCR based on available provider
 */
async function processOCR(imageUrl: string): Promise<OCRResult> {
  // Prefer Veryfi if configured
  if (VERYFI_CLIENT_ID && VERYFI_API_KEY) {
    return callVeryfiOCR(imageUrl)
  }
  
  // Fall back to Nanonets
  if (NANONETS_API_KEY && NANONETS_MODEL_ID) {
    return callNanonetsOCR(imageUrl)
  }
  
  throw new Error('No OCR provider configured. Set VERYFI_* or NANONETS_* environment variables.')
}

serve(async (req: Request) => {
  // Handle CORS preflight
  const corsResponse = handleCors(req)
  if (corsResponse) return corsResponse

  // Declare receipt_id outside try block so it's accessible in catch for error recording
  let receipt_id: string | undefined

  try {
    const body: ProcessReceiptRequest = await req.json()
    receipt_id = body.receipt_id
    
    if (!receipt_id) {
      return errorResponse('receipt_id is required', 400)
    }

    const supabase = createAdminClient()

    // 1. Fetch receipt from database
    // NOTE: We explicitly fetch store_id from the receipt record for all store-scoped operations
    const { data: receipt, error: receiptError } = await supabase
      .from('receipts')
      .select('id, store_id, image_storage_path, status')
      .eq('id', receipt_id)
      .single()

    if (receiptError || !receipt) {
      return errorResponse(`Receipt not found: ${receiptError?.message}`, 404)
    }

    // Store ID from the receipt record - used for all store-scoped operations
    const storeId = receipt.store_id

    if (receipt.status !== 'pending_ocr') {
      return errorResponse(`Receipt already processed. Status: ${receipt.status}`, 400)
    }

    if (!receipt.image_storage_path) {
      return errorResponse('Receipt has no image', 400)
    }

    // 2. Get signed URL for the image
    const imageUrl = await getStorageSignedUrl(
      supabase,
      'receipts',
      receipt.image_storage_path
    )

    if (!imageUrl) {
      return errorResponse('Could not get image URL', 500)
    }

    // 3. Call OCR API
    console.log(`Processing receipt ${receipt_id} with OCR...`)
    const ocrResult = await processOCR(imageUrl)
    console.log(`OCR extracted ${ocrResult.line_items.length} line items`)

    // 4. Update receipt with OCR results
    // NOTE: Status remains 'pending_ocr' - the match-line-items function
    // will set it to 'pending_review' after matching completes.
    // This prevents the UI from showing "0 matched" when it loads before matching finishes.
    const { error: updateError } = await supabase
      .from('receipts')
      .update({
        ocr_provider: ocrResult.provider,
        raw_ocr_json: ocrResult.raw_response,
        total_amount: ocrResult.total_amount,
        receipt_date: ocrResult.receipt_date,
      })
      .eq('id', receipt_id)

    if (updateError) {
      throw new Error(`Failed to update receipt: ${updateError.message}`)
    }

    // 5. Insert raw line items with status 'unmatched'
    const lineItemsToInsert = ocrResult.line_items.map((item) => ({
      receipt_id,
      raw_description: item.description,
      raw_sku: item.sku || null,
      qty: item.quantity,
      unit_cost: item.unit_price || null,
      line_total: item.total || null,
      match_status: 'unmatched',
    }))

    if (lineItemsToInsert.length > 0) {
      const { error: insertError } = await supabase
        .from('receipt_line_items')
        .insert(lineItemsToInsert)

      if (insertError) {
        throw new Error(`Failed to insert line items: ${insertError.message}`)
      }
    }

    // 6. Invoke match-line-items function
    // The match-line-items function will use receipt.store_id to scope product matching
    const matchFunctionUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/match-line-items`
    
    // Fire and forget - don't wait for matching to complete
    // Pass receipt_id only - the function will fetch store_id from the receipt record
    fetch(matchFunctionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
      },
      body: JSON.stringify({ receipt_id }),
    }).catch((err) => {
      console.error('Failed to invoke match-line-items:', err)
    })

    console.log(`Receipt ${receipt_id} processed for store ${storeId}`)

    return jsonResponse({
      success: true,
      line_items_count: ocrResult.line_items.length,
      ocr_provider: ocrResult.provider,
    })
  } catch (error) {
    console.error('Error processing receipt:', error)
    
    // Record the error in the receipt's raw_ocr_json field so users can see what failed
    if (receipt_id) {
      try {
        const supabase = createAdminClient()
        await supabase
          .from('receipts')
          .update({
            raw_ocr_json: {
              error: error instanceof Error ? error.message : 'Unknown error',
              error_at: new Date().toISOString(),
            }
          })
          .eq('id', receipt_id)
      } catch (updateError) {
        // Don't fail the error response if we can't update the receipt
        console.error('Failed to record OCR error in receipt:', updateError)
      }
    }
    
    return errorResponse(
      error instanceof Error ? error.message : 'Unknown error',
      500
    )
  }
})
