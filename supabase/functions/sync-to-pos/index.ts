/**
 * Sync to POS Edge Function
 * 
 * Push inventory updates to Clover POS system.
 * 
 * Input: { store_id: string, product_id: string, new_qty: number }
 * Output: { success: boolean, pos_item_id: string }
 * 
 * IMPORTANT: The store_id should come from the receipt.store_id when called
 * from receipt processing flows. This ensures inventory syncs to the correct
 * store's POS system. Never perform implicit store lookups - always use
 * the explicit store_id provided in the request.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { corsHeaders, handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { createAdminClient } from '../_shared/supabase-client.ts'

interface SyncToPosRequest {
  store_id: string
  product_id: string
  new_qty: number
}

interface PosConfig {
  provider: 'clover' | 'square'
  merchant_id: string
  access_token: string
  environment?: 'sandbox' | 'production'
}

interface CloverInventoryResponse {
  id: string
  item: {
    id: string
  }
  quantity: number
}

/**
 * Get Clover API base URL based on environment
 */
function getCloverBaseUrl(environment: string = 'production'): string {
  return environment === 'sandbox' 
    ? 'https://sandbox.dev.clover.com'
    : 'https://api.clover.com'
}

/**
 * Find the Clover item ID for a product (by SKU or UPC)
 */
async function findCloverItemId(
  posConfig: PosConfig,
  product: { sku: string | null; upc: string | null; name: string }
): Promise<string | null> {
  const baseUrl = getCloverBaseUrl(posConfig.environment)
  
  // Try to find by SKU first
  if (product.sku) {
    const response = await fetch(
      `${baseUrl}/v3/merchants/${posConfig.merchant_id}/items?filter=sku=${encodeURIComponent(product.sku)}`,
      {
        headers: {
          'Authorization': `Bearer ${posConfig.access_token}`,
          'Content-Type': 'application/json',
        },
      }
    )
    
    if (response.ok) {
      const data = await response.json()
      if (data.elements && data.elements.length > 0) {
        return data.elements[0].id
      }
    }
  }
  
  // Try to find by UPC/barcode
  if (product.upc) {
    const response = await fetch(
      `${baseUrl}/v3/merchants/${posConfig.merchant_id}/items?filter=code=${encodeURIComponent(product.upc)}`,
      {
        headers: {
          'Authorization': `Bearer ${posConfig.access_token}`,
          'Content-Type': 'application/json',
        },
      }
    )
    
    if (response.ok) {
      const data = await response.json()
      if (data.elements && data.elements.length > 0) {
        return data.elements[0].id
      }
    }
  }
  
  return null
}

/**
 * Update Clover item stock quantity
 */
async function updateCloverStock(
  posConfig: PosConfig,
  itemId: string,
  quantity: number
): Promise<{ success: boolean; error?: string }> {
  const baseUrl = getCloverBaseUrl(posConfig.environment)
  
  // Clover uses item_stocks endpoint for inventory
  const response = await fetch(
    `${baseUrl}/v3/merchants/${posConfig.merchant_id}/item_stocks/${itemId}`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${posConfig.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        quantity: Math.round(quantity), // Clover requires integer quantities
      }),
    }
  )

  if (!response.ok) {
    const errorText = await response.text()
    return { 
      success: false, 
      error: `Clover API error: ${response.status} - ${errorText}` 
    }
  }

  return { success: true }
}

/**
 * Log sync operation to pos_sync_log table
 */
async function logSync(
  supabase: ReturnType<typeof createAdminClient>,
  storeId: string,
  provider: string,
  entityId: string,
  status: 'success' | 'failed' | 'pending',
  payload: unknown,
  errorMessage?: string
): Promise<void> {
  await supabase.from('pos_sync_log').insert({
    store_id: storeId,
    pos_provider: provider,
    direction: 'outbound',
    entity_type: 'inventory',
    entity_id: entityId,
    status,
    payload,
    error_message: errorMessage,
  })
}

serve(async (req: Request) => {
  // Handle CORS preflight
  const corsResponse = handleCors(req)
  if (corsResponse) return corsResponse

  try {
    const { store_id, product_id, new_qty }: SyncToPosRequest = await req.json()
    
    if (!store_id || !product_id || new_qty === undefined) {
      return errorResponse('store_id, product_id, and new_qty are required', 400)
    }

    const supabase = createAdminClient()

    // NOTE: store_id comes from the request - callers should use receipt.store_id
    // when triggering this from receipt approval flows
    console.log(`Syncing product ${product_id} for store ${store_id}`)

    // 1. Fetch store's POS config using the explicit store_id
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, pos_config')
      .eq('id', store_id)
      .single()

    if (storeError || !store) {
      return errorResponse(`Store not found: ${storeError?.message}`, 404)
    }

    const posConfig = store.pos_config as PosConfig | null

    if (!posConfig) {
      return errorResponse('Store has no POS configuration', 400)
    }

    if (!posConfig.merchant_id || !posConfig.access_token) {
      return errorResponse('POS configuration is incomplete (missing merchant_id or access_token)', 400)
    }

    // 2. Fetch product details - verify product belongs to the specified store
    // This ensures we're syncing the correct product for this store
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, name, sku, upc')
      .eq('id', product_id)
      .eq('store_id', store_id)  // Explicit store_id from request
      .single()

    if (productError || !product) {
      return errorResponse(`Product not found: ${productError?.message}`, 404)
    }

    // 3. Find corresponding POS item
    let posItemId: string | null = null

    if (posConfig.provider === 'clover') {
      posItemId = await findCloverItemId(posConfig, product)
    } else {
      // Future: Add Square support
      await logSync(supabase, store_id, posConfig.provider, product_id, 'failed', 
        { product_id, new_qty }, `Unsupported POS provider: ${posConfig.provider}`)
      return errorResponse(`Unsupported POS provider: ${posConfig.provider}`, 400)
    }

    if (!posItemId) {
      await logSync(supabase, store_id, posConfig.provider, product_id, 'failed',
        { product_id, product_sku: product.sku, product_upc: product.upc, new_qty },
        'Could not find matching item in POS system')
      return errorResponse('Could not find matching item in POS system', 404)
    }

    // 4. Update stock in POS
    console.log(`Syncing product ${product_id} to ${posConfig.provider} item ${posItemId} with qty ${new_qty}`)
    
    const syncResult = await updateCloverStock(posConfig, posItemId, new_qty)

    // 5. Log the sync result
    await logSync(
      supabase,
      store_id,
      posConfig.provider,
      posItemId,
      syncResult.success ? 'success' : 'failed',
      {
        product_id,
        pos_item_id: posItemId,
        new_qty,
      },
      syncResult.error
    )

    if (!syncResult.success) {
      return errorResponse(syncResult.error || 'Failed to sync with POS', 500)
    }

    return jsonResponse({
      success: true,
      pos_item_id: posItemId,
    })
  } catch (error) {
    console.error('Error syncing to POS:', error)
    return errorResponse(
      error instanceof Error ? error.message : 'Unknown error',
      500
    )
  }
})
