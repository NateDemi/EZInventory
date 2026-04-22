# Inventory Tracker Deployment Guide

This guide covers the complete deployment process for the Inventory Tracker application, including database setup, storage configuration, edge functions, and Next.js deployment to Vercel.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Database Setup](#2-database-setup)
3. [Storage Setup](#3-storage-setup)
4. [Edge Functions Deployment](#4-edge-functions-deployment)
5. [Next.js Deployment to Vercel](#5-nextjs-deployment-to-vercel)
6. [Environment Variables Reference](#6-environment-variables-reference)
7. [Post-Deployment Verification](#7-post-deployment-verification)
8. [Troubleshooting](#8-troubleshooting)

---

## 1. Prerequisites

Before deploying, ensure you have the following installed and configured:

### Required Software

| Tool | Version | Installation |
|------|---------|--------------|
| Node.js | 18+ | [nodejs.org](https://nodejs.org) |
| Supabase CLI | Latest | `npm install -g supabase` |
| Vercel CLI | Latest | `npm install -g vercel` |
| Git | Latest | [git-scm.com](https://git-scm.com) |

### Required Accounts & Services

- **Supabase Project**: Create at [supabase.com](https://supabase.com)
- **Vercel Account**: Create at [vercel.com](https://vercel.com)
- **GitHub Repository**: For Vercel deployment integration
- **Veryfi Account** *(optional)*: For receipt OCR processing
- **Clover Developer Account** *(optional)*: For POS integration

### Verify Installation

```bash
# Check Node.js version
node --version  # Should be 18.x or higher

# Check Supabase CLI
supabase --version

# Check Vercel CLI
vercel --version
```

---

## 2. Database Setup

### Step 1: Access Supabase SQL Editor

1. Navigate to your Supabase project dashboard
2. Click **SQL Editor** in the left sidebar
3. Click **New query**

### Step 2: Run Schema Migration

1. Open [`schema.sql`](../schema.sql) from the project root
2. Copy the entire contents
3. Paste into the Supabase SQL Editor
4. Click **Run** to execute

The schema creates the following tables:

| Table | Description |
|-------|-------------|
| `profiles` | User profiles linked to auth.users |
| `stores` | Multi-tenant store configuration |
| `products` | Product catalog per store |
| `inventory` | Current stock levels |
| `vendors` | Supplier information |
| `vendor_item_mappings` | Learning table for receipt matching |
| `receipts` | Uploaded receipt documents |
| `receipt_line_items` | Parsed line items from receipts |
| `inventory_transactions` | Audit log of all stock changes |
| `pos_sync_log` | POS integration sync history |

### Step 3: Verify Row Level Security

The schema automatically enables RLS on all tables. Verify by running:

```sql
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public';
```

All tables should show `rowsecurity = true`.

### Step 4: Verify Tables Created

```sql
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
ORDER BY table_name;
```

Expected output:
- `inventory`
- `inventory_transactions`
- `pos_sync_log`
- `products`
- `profiles`
- `receipt_line_items`
- `receipts`
- `stores`
- `vendor_item_mappings`
- `vendors`

### Step 5: Verify Triggers

```sql
SELECT trigger_name, event_object_table 
FROM information_schema.triggers 
WHERE trigger_schema = 'public';
```

Expected triggers:
- `on_auth_user_created` on `auth.users`
- `trg_inventory_transaction` on `inventory_transactions`

---

## 3. Storage Setup

### Step 1: Create the Receipts Bucket

1. In Supabase Dashboard, go to **Storage**
2. Click **New bucket**
3. Configure:
   - **Name**: `receipts`
   - **Public bucket**: `No` (keep private for authenticated access)
   - **File size limit**: `10MB` (recommended for receipt images)
   - **Allowed MIME types**: `image/jpeg, image/png, image/webp, application/pdf`

### Step 2: Configure RLS Policies for Storage

In the SQL Editor, run the following to set up storage policies:

```sql
-- Allow authenticated users to upload receipts to their store folder
CREATE POLICY "Users can upload receipts"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'receipts' AND
  (storage.foldername(name))[1] IN (
    SELECT id::text FROM stores WHERE owner_id = auth.uid()
  )
);

-- Allow users to read their own receipts
CREATE POLICY "Users can read own receipts"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'receipts' AND
  (storage.foldername(name))[1] IN (
    SELECT id::text FROM stores WHERE owner_id = auth.uid()
  )
);

-- Allow users to delete their own receipts
CREATE POLICY "Users can delete own receipts"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'receipts' AND
  (storage.foldername(name))[1] IN (
    SELECT id::text FROM stores WHERE owner_id = auth.uid()
  )
);
```

### Step 3: Verify Storage Configuration

1. Go to **Storage** → **Policies**
2. Confirm all three policies are listed under the `receipts` bucket

---

## 4. Edge Functions Deployment

### Step 1: Authenticate with Supabase

```bash
supabase login
```

This opens a browser window for authentication. Complete the login flow.

### Step 2: Link to Your Project

```bash
supabase link --project-ref xyzabc123
```

Replace `xyzabc123` with your actual project reference from Supabase Dashboard → Settings → General.

### Step 3: Configure Edge Function Secrets

Set required secrets for the edge functions:

```bash
# Veryfi OCR credentials
supabase secrets set VERYFI_CLIENT_ID=your-client-id
supabase secrets set VERYFI_CLIENT_SECRET=your-client-secret
supabase secrets set VERYFI_USERNAME=your-username
supabase secrets set VERYFI_API_KEY=your-api-key

# Alternative: Nanonets OCR
supabase secrets set NANONETS_API_KEY=your-nanonets-key
supabase secrets set NANONETS_MODEL_ID=your-model-id

# OpenAI for AI matching
supabase secrets set OPENAI_API_KEY=sk-your-openai-key

# Clover POS integration
supabase secrets set CLOVER_API_KEY=your-clover-api-key
supabase secrets set CLOVER_ACCESS_TOKEN=your-access-token
```

### Step 4: Deploy Edge Functions

Deploy all three edge functions:

```bash
# Process uploaded receipts through OCR
supabase functions deploy process-receipt

# Match line items to products using AI
supabase functions deploy match-line-items

# Sync inventory to POS system
supabase functions deploy sync-to-pos
```

### Step 5: Verify Deployment

```bash
supabase functions list
```

All three functions should show `ACTIVE` status.

### Edge Functions Overview

| Function | Purpose | Trigger |
|----------|---------|---------|
| `process-receipt` | OCR processing via Veryfi/Nanonets | Called after receipt upload |
| `match-line-items` | AI-powered product matching | Called after OCR completes |
| `sync-to-pos` | Push inventory changes to Clover | Called after receipt approval |

---

## 5. Next.js Deployment to Vercel

### Step 1: Push to GitHub

Ensure your code is pushed to a GitHub repository:

```bash
git add .
git commit -m "Prepare for production deployment"
git push origin main
```

### Step 2: Connect Vercel to Repository

**Option A: Via Vercel Dashboard**

1. Go to [vercel.com/new](https://vercel.com/new)
2. Click **Import Git Repository**
3. Select your GitHub repository
4. Click **Import**

**Option B: Via CLI**

```bash
vercel
```

Follow the prompts to link your project.

### Step 3: Configure Environment Variables

In Vercel Dashboard → Your Project → Settings → Environment Variables, add:

| Variable | Value | Environment |
|----------|-------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://xyzabc123.supabase.co` | All |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your anon key | All |
| `SUPABASE_SERVICE_ROLE_KEY` | Your service role key | Production, Preview |
| `OPENAI_API_KEY` | `sk-...` | Production, Preview |
| `VERYFI_CLIENT_ID` | Your Veryfi client ID | Production, Preview |
| `VERYFI_CLIENT_SECRET` | Your Veryfi client secret | Production, Preview |
| `VERYFI_USERNAME` | Your Veryfi username | Production, Preview |
| `VERYFI_API_KEY` | Your Veryfi API key | Production, Preview |
| `CLOVER_API_KEY` | Your Clover API key | Production, Preview |
| `CLOVER_MERCHANT_ID` | Your Clover merchant ID | Production, Preview |
| `CLOVER_ACCESS_TOKEN` | Your Clover access token | Production, Preview |

### Step 4: Deploy

**Via Dashboard**: Click **Deploy**

**Via CLI**:

```bash
vercel --prod
```

### Step 5: Configure Custom Domain (Optional)

1. Go to Vercel Dashboard → Your Project → Settings → Domains
2. Add your custom domain
3. Follow DNS configuration instructions

---

## 6. Environment Variables Reference

### Local Development (`.env.local`)

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://xyzabc123.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# OpenAI
OPENAI_API_KEY=sk-...

# Veryfi OCR
VERYFI_CLIENT_ID=your-client-id
VERYFI_CLIENT_SECRET=your-client-secret
VERYFI_USERNAME=your-username
VERYFI_API_KEY=your-api-key

# Clover POS
CLOVER_API_KEY=your-api-key
CLOVER_MERCHANT_ID=your-merchant-id
CLOVER_ACCESS_TOKEN=your-access-token
```

### Vercel Production Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | ✅ |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key | ✅ |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key | ✅ |
| `OPENAI_API_KEY` | OpenAI API key for AI matching | ✅ |
| `VERYFI_CLIENT_ID` | Veryfi client ID | ⚠️ If using Veryfi |
| `VERYFI_CLIENT_SECRET` | Veryfi client secret | ⚠️ If using Veryfi |
| `VERYFI_USERNAME` | Veryfi username | ⚠️ If using Veryfi |
| `VERYFI_API_KEY` | Veryfi API key | ⚠️ If using Veryfi |
| `CLOVER_API_KEY` | Clover API key | ⚠️ If using Clover |
| `CLOVER_MERCHANT_ID` | Clover merchant ID | ⚠️ If using Clover |
| `CLOVER_ACCESS_TOKEN` | Clover access token | ⚠️ If using Clover |

### Supabase Edge Functions Secrets

| Secret | Description | Required |
|--------|-------------|----------|
| `SUPABASE_URL` | Auto-injected by Supabase | Auto |
| `SUPABASE_SERVICE_ROLE_KEY` | Auto-injected by Supabase | Auto |
| `OPENAI_API_KEY` | For AI matching | ✅ |
| `VERYFI_CLIENT_ID` | Veryfi OCR | ⚠️ |
| `VERYFI_CLIENT_SECRET` | Veryfi OCR | ⚠️ |
| `VERYFI_USERNAME` | Veryfi OCR | ⚠️ |
| `VERYFI_API_KEY` | Veryfi OCR | ⚠️ |
| `NANONETS_API_KEY` | Alternative OCR | ⚠️ |
| `NANONETS_MODEL_ID` | Alternative OCR | ⚠️ |
| `CLOVER_API_KEY` | POS sync | ⚠️ |
| `CLOVER_ACCESS_TOKEN` | POS sync | ⚠️ |

---

## 7. Post-Deployment Verification

### Test 1: Authentication Flow

1. Navigate to `/register`
2. Create a new account
3. Verify email confirmation (if enabled)
4. Log in at `/login`
5. Confirm redirect to dashboard

**Expected**: User can register, log in, and see the dashboard.

### Test 2: Store Setup

1. After login, create a new store
2. Verify store appears in the dashboard

**Expected**: Store is created and user is set as owner.

### Test 3: Receipt Upload

1. Go to **Receipts** → **New Receipt**
2. Upload a sample receipt image
3. Verify upload success message

**Expected**: Receipt uploads to Supabase Storage, record created with `pending_ocr` status.

### Test 4: OCR Processing

1. After upload, verify the `process-receipt` edge function triggers
2. Check receipt status changes to `pending_review`
3. Verify line items are extracted

**To verify via Supabase Dashboard**:
```sql
SELECT id, status, ocr_provider 
FROM receipts 
ORDER BY created_at DESC 
LIMIT 5;
```

### Test 5: Inventory Update

1. Review and approve a receipt
2. Check inventory levels updated

**To verify**:
```sql
SELECT p.name, i.qty_on_hand 
FROM inventory i 
JOIN products p ON p.id = i.product_id 
LIMIT 10;
```

### Test 6: Database Trigger

Verify the inventory transaction trigger is working:

```sql
-- Insert a test transaction
INSERT INTO inventory_transactions (store_id, product_id, transaction_type, qty_delta, source)
VALUES ('your-store-id', 'your-product-id', 'adjustment', 5, 'deployment_test');

-- Check inventory updated
SELECT qty_on_hand FROM inventory WHERE product_id = 'your-product-id';
```

---

## 8. Troubleshooting

### Authentication Issues

| Problem | Solution |
|---------|----------|
| "Invalid API key" | Verify `NEXT_PUBLIC_SUPABASE_ANON_KEY` is correct |
| Registration fails silently | Check Supabase Auth settings, ensure email provider is configured |
| Session not persisting | Verify cookies are enabled, check domain configuration |

### Database Issues

| Problem | Solution |
|---------|----------|
| "permission denied for table" | RLS policies may be blocking access. Check user owns the store. |
| Trigger not firing | Verify trigger exists: `SELECT * FROM information_schema.triggers` |
| Foreign key violation | Ensure referenced records exist (e.g., store before product) |

### Storage Issues

| Problem | Solution |
|---------|----------|
| Upload fails with 403 | Check storage RLS policies allow insert |
| File not found | Verify file path format matches policy expectations |
| Bucket not found | Ensure `receipts` bucket was created |

### Edge Function Issues

| Problem | Solution |
|---------|----------|
| Function timeout | Increase timeout in `supabase/config.toml` or optimize function |
| "Missing environment variable" | Set secret via `supabase secrets set` |
| CORS errors | Verify CORS headers in `_shared/cors.ts` |
| Function not triggering | Check function is deployed: `supabase functions list` |

**View Edge Function Logs**:
```bash
supabase functions logs process-receipt --tail
```

### Vercel Deployment Issues

| Problem | Solution |
|---------|----------|
| Build fails | Check `next build` works locally |
| Environment variables not working | Redeploy after adding variables |
| API routes returning 500 | Check Vercel function logs |

**View Vercel Logs**:
```bash
vercel logs --follow
```

### Common Error Messages

**"relation does not exist"**
- Schema not applied. Re-run `schema.sql` in SQL Editor.

**"new row violates row-level security policy"**
- User doesn't own the store they're trying to access
- Check `owner_id` on the `stores` table matches `auth.uid()`

**"JWT expired"**
- Refresh the page to get a new session
- Check token refresh is working in the Supabase client

**"Function invocation failed"**
- Check secrets are set correctly
- View function logs for detailed error

---

## Quick Reference Commands

```bash
# Supabase
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy FUNCTION_NAME
supabase functions list
supabase functions logs FUNCTION_NAME --tail
supabase secrets set KEY=value
supabase secrets list

# Vercel
vercel                    # Deploy preview
vercel --prod             # Deploy production
vercel logs --follow      # Stream logs
vercel env pull           # Pull env vars to .env.local

# Local Development
npm run dev               # Start dev server
npm run build             # Production build
npm run lint              # Run linting
```

---

## Support

For additional help:
- **Supabase Documentation**: [supabase.com/docs](https://supabase.com/docs)
- **Vercel Documentation**: [vercel.com/docs](https://vercel.com/docs)
- **Next.js Documentation**: [nextjs.org/docs](https://nextjs.org/docs)
