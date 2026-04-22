import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyStoreOwnership } from '@/lib/supabase/queries';
import { getActiveStoreId } from '@/lib/store-cookie';
import { z } from 'zod';
import type { Store, Receipt, ReceiptInsert } from '@/types/database';

// Validate file type and size
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const formDataSchema = z.object({
  vendor_id: z.string().uuid().optional(),
  store_id: z.string().uuid().optional(),
});

/**
 * POST /api/receipts/upload
 * Upload receipt image and create receipt record with status 'pending_ocr'
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // 1. Validate user is authenticated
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
    const vendorIdRaw = formData.get('vendor_id') as string | null;
    const storeIdRaw = formData.get('store_id') as string | null;

    // 3. Determine store ID (from form data or fallback to cookie)
    let storeId = storeIdRaw;
    if (!storeId) {
      const cookieStore = await cookies();
      storeId = getActiveStoreId(cookieStore) ?? null;
    }

    if (!storeId) {
      return NextResponse.json(
        { error: 'store_id is required' },
        { status: 400 }
      );
    }

    // 4. Verify user owns this store
    const store = await verifyStoreOwnership(supabase, storeId);
    if (!store) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this store' },
        { status: 403 }
      );
    }

    if (!file) {
      return NextResponse.json(
        { error: 'File is required' },
        { status: 400 }
      );
    }

    // Validate file type
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: `Invalid file type. Allowed: ${ALLOWED_TYPES.join(', ')}` },
        { status: 400 }
      );
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File exceeds 10MB limit' },
        { status: 413 }
      );
    }

    // Validate optional vendor_id
    let vendorId: string | undefined;
    if (vendorIdRaw) {
      const parsed = formDataSchema.safeParse({ vendor_id: vendorIdRaw });
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Invalid vendor_id format' },
          { status: 400 }
        );
      }
      vendorId = parsed.data.vendor_id;
    }

    // Generate file extension from mime type
    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };
    const fileExt = extMap[file.type] || 'jpg';

    // Generate a unique receipt ID for storage path
    const tempReceiptId = crypto.randomUUID();
    const storagePath = `${store.id}/${tempReceiptId}.${fileExt}`;

    // 4. Upload image to Supabase Storage bucket 'receipts'
    // Use admin client to bypass storage RLS — auth & store ownership already validated above
    const adminSupabase = createAdminClient();
    const fileBuffer = await file.arrayBuffer();
    const { error: uploadError } = await adminSupabase.storage
      .from('receipts')
      .upload(storagePath, fileBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      console.error('Storage upload error:', uploadError);
      return NextResponse.json(
        { error: 'Failed to upload file' },
        { status: 500 }
      );
    }

    // Get public URL for the uploaded image
    const { data: urlData } = adminSupabase.storage
      .from('receipts')
      .getPublicUrl(storagePath);

    // 5. Create receipt record with status 'pending_ocr'
    const receiptInsert: ReceiptInsert = {
      store_id: store.id,
      vendor_id: vendorId ?? null,
      status: 'pending_ocr',
      image_storage_path: storagePath,
    };

    const { data: receiptData, error: insertError } = await supabase
      .from('receipts')
      .insert(receiptInsert as never)
      .select('id, status')
      .single();

    const receipt = receiptData as Pick<Receipt, 'id' | 'status'> | null;

    if (insertError || !receipt) {
      console.error('Receipt insert error:', insertError);
      // Clean up uploaded file on failure
      await adminSupabase.storage.from('receipts').remove([storagePath]);
      return NextResponse.json(
        { error: 'Failed to create receipt record' },
        { status: 500 }
      );
    }

    // 6. Trigger process-receipt Edge Function
    // Must await this call - on Vercel, the serverless runtime freezes when the handler returns,
    // killing any in-flight requests if not awaited.
    const functionUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/process-receipt`;

    try {
      const edgeFunctionResponse = await fetch(functionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
        body: JSON.stringify({ receipt_id: receipt.id }),
      });
      
      if (!edgeFunctionResponse.ok) {
        console.error(
          `[upload] Edge Function returned error for receipt ${receipt.id}:`,
          edgeFunctionResponse.status,
          await edgeFunctionResponse.text().catch(() => 'Unable to read response body')
        );
      } else {
        console.log(`[upload] Triggered process-receipt for receipt ${receipt.id}`);
      }
    } catch (err) {
      // Log the error but don't fail the upload - the receipt was saved successfully
      console.error(`[upload] Failed to trigger process-receipt for receipt ${receipt.id}:`, err);
    }

    // 7. Return receipt_id and image_url for frontend
    return NextResponse.json(
      {
        receipt_id: receipt.id,
        image_url: urlData.publicUrl,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Receipt upload error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}