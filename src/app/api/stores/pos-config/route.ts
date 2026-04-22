import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyStoreOwnership } from '@/lib/supabase/queries';
import type { PosConfig, Store } from '@/types/database';

/**
 * POST /api/stores/pos-config
 * Save or update POS configuration for a store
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

    // 2. Parse and validate request body
    const body = await request.json();
    const { store_id, merchant_id, api_key, environment } = body;

    // Validate required fields
    if (!store_id) {
      return NextResponse.json(
        { error: 'store_id is required' },
        { status: 400 }
      );
    }

    if (!merchant_id) {
      return NextResponse.json(
        { error: 'merchant_id is required' },
        { status: 400 }
      );
    }

    if (!api_key) {
      return NextResponse.json(
        { error: 'api_key is required' },
        { status: 400 }
      );
    }

    if (!environment || !['sandbox', 'production'].includes(environment)) {
      return NextResponse.json(
        { error: 'environment must be "sandbox" or "production"' },
        { status: 400 }
      );
    }

    // 3. Verify user owns this store
    const store = await verifyStoreOwnership(supabase, store_id);
    if (!store) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this store' },
        { status: 403 }
      );
    }

    // 4. Construct POS config object
    const posConfig: PosConfig = {
      provider: 'clover',
      merchant_id,
      api_key,
      environment,
      connected_at: new Date().toISOString(),
    };

    // 5. Update store's pos_config column
    const { data, error: updateError } = await supabase
      .from('stores')
      .update({ pos_config: posConfig } as never)
      .eq('id', store_id)
      .select()
      .single();

    if (updateError) {
      console.error('Error updating POS config:', updateError);
      return NextResponse.json(
        { error: 'Failed to update POS configuration' },
        { status: 500 }
      );
    }

    const updatedStore = data as Store;

    return NextResponse.json({
      success: true,
      pos_config: updatedStore.pos_config,
    });
  } catch (error) {
    console.error('POST /api/stores/pos-config error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/stores/pos-config
 * Clear POS configuration for a store
 */
export async function DELETE(request: NextRequest) {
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

    // 2. Get store_id from query params or body
    let store_id: string | null = null;

    // Try query params first
    const searchParams = request.nextUrl.searchParams;
    store_id = searchParams.get('store_id');

    // If not in query params, try request body
    if (!store_id) {
      try {
        const body = await request.json();
        store_id = body.store_id;
      } catch {
        // No body or invalid JSON - that's fine if we have query param
      }
    }

    if (!store_id) {
      return NextResponse.json(
        { error: 'store_id is required' },
        { status: 400 }
      );
    }

    // 3. Verify user owns this store
    const store = await verifyStoreOwnership(supabase, store_id);
    if (!store) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this store' },
        { status: 403 }
      );
    }

    // 4. Set pos_config to null
    const { error: updateError } = await supabase
      .from('stores')
      .update({ pos_config: null } as never)
      .eq('id', store_id);

    if (updateError) {
      console.error('Error clearing POS config:', updateError);
      return NextResponse.json(
        { error: 'Failed to clear POS configuration' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'POS configuration cleared',
    });
  } catch (error) {
    console.error('DELETE /api/stores/pos-config error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
