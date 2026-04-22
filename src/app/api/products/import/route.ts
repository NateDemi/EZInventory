import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { verifyStoreOwnership } from '@/lib/supabase/queries';
import { getActiveStoreId } from '@/lib/store-cookie';
import type { ProductInsert, InventoryTransactionInsert, Product } from '@/types/database';

// ============================================================
// TYPES
// ============================================================

interface ImportResult {
  total: number;
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; error: string }>;
}

interface MappedRow {
  product: ProductInsert;
  stockCount: number | null;
}

// ============================================================
// CSV PARSING HELPERS
// ============================================================

/**
 * Parse CSV content into headers and row objects
 */
function parseCSV(content: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = content.trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/"/g, ''));
  const rows = lines.slice(1).map(line => {
    const values = line.split(',').map(v => v.trim().replace(/"/g, ''));
    return headers.reduce((obj, header, i) => {
      obj[header] = values[i] || '';
      return obj;
    }, {} as Record<string, string>);
  });
  return { headers, rows };
}

/**
 * Map a CSV row to product data and stock count
 */
function mapCsvRow(row: Record<string, string>, storeId: string): MappedRow | null {
  const name = row['name'] || row['product_name'];
  if (!name) return null; // Skip rows without name

  return {
    product: {
      store_id: storeId,
      name,
      sku: row['sku'] || row['code'] || null,
      upc: row['upc'] || row['barcode'] || null,
      category: row['category'] || null,
      unit_cost: parseFloat(row['cost']) || null,
      retail_price: parseFloat(row['price']) || null,
      unit_of_measure: row['unit_name'] || row['unit'] || 'EA',
      reorder_point: parseInt(row['reorder_point']) || 0,
      reorder_qty: parseInt(row['reorder_qty']) || 0,
    },
    stockCount: parseFloat(row['stock_count'] || row['quantity'] || row['qty']) || null,
  };
}

// ============================================================
// POST HANDLER
// ============================================================

/**
 * POST /api/products/import
 * Import products from CSV file
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // 1. Authenticate user
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 2. Parse FormData
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const requestStoreId = formData.get('store_id') as string | null;

    if (!file) {
      return NextResponse.json(
        { error: 'No file provided' },
        { status: 400 }
      );
    }

    // Validate file type
    if (!file.name.endsWith('.csv') && file.type !== 'text/csv') {
      return NextResponse.json(
        { error: 'Invalid file type. Please upload a CSV file.' },
        { status: 400 }
      );
    }

    // 3. Determine store ID (from request or cookie)
    let storeId: string | undefined = requestStoreId || undefined;
    if (!storeId) {
      const cookieStore = await cookies();
      storeId = getActiveStoreId(cookieStore);
    }

    if (!storeId) {
      return NextResponse.json(
        { error: 'store_id is required' },
        { status: 400 }
      );
    }

    // 4. Verify store ownership
    const store = await verifyStoreOwnership(supabase, storeId);
    if (!store) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this store' },
        { status: 403 }
      );
    }

    // 5. Parse CSV file content
    const content = await file.text();
    const { rows } = parseCSV(content);

    // 6. Process each row
    const result: ImportResult = {
      total: rows.length,
      created: 0,
      updated: 0,
      skipped: 0,
      errors: [],
    };

    for (let i = 0; i < rows.length; i++) {
      const rowNumber = i + 2; // +2 because row 1 is headers, and we're 1-indexed
      const row = rows[i];

      try {
        // Map CSV row to product data
        const mapped = mapCsvRow(row, storeId);

        if (!mapped) {
          result.skipped++;
          result.errors.push({ row: rowNumber, error: 'Missing required field: name' });
          continue;
        }

        const { product: productData, stockCount } = mapped;

        let product: Product | null = null;
        let isUpdate = false;

        // 7. Upsert product based on SKU
        if (productData.sku) {
          // Check if product with same SKU already exists for this store
          const { data: existingProduct } = await supabase
            .from('products')
            .select('id, created_at')
            .eq('store_id', storeId)
            .eq('sku', productData.sku)
            .single();

          isUpdate = !!existingProduct;

          // Use upsert with ON CONFLICT
          const { data, error } = await supabase
            .from('products')
            .upsert(
              productData as never,
              { onConflict: 'store_id,sku', ignoreDuplicates: false }
            )
            .select()
            .single();

          if (error) {
            result.errors.push({ row: rowNumber, error: error.message });
            result.skipped++;
            continue;
          }

          product = data as Product;
        } else {
          // No SKU - just insert (could create duplicates)
          const { data, error } = await supabase
            .from('products')
            .insert(productData as never)
            .select()
            .single();

          if (error) {
            result.errors.push({ row: rowNumber, error: error.message });
            result.skipped++;
            continue;
          }

          product = data as Product;
          isUpdate = false;
        }

        if (isUpdate) {
          result.updated++;
        } else {
          result.created++;
        }

        // 8. Create inventory transaction for stock count > 0
        if (product && stockCount && stockCount > 0) {
          const transaction: InventoryTransactionInsert = {
            store_id: storeId,
            product_id: product.id,
            transaction_type: 'adjustment',
            qty_delta: stockCount,
            unit_cost: productData.unit_cost || null,
            source: 'csv_import',
          };

          const { error: txError } = await supabase
            .from('inventory_transactions')
            .insert(transaction as never);

          if (txError) {
            // Log but don't fail the import
            console.error(`Failed to create inventory transaction for row ${rowNumber}:`, txError);
          }
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        result.errors.push({ row: rowNumber, error: errorMessage });
        result.skipped++;
      }
    }

    // 9. Return import summary
    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error('Product import error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
