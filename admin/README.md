# FootwearKart Warehouse Console

This is a PC-first, single-file HTML console. It uses the Firebase Web SDK in the browser and talks directly to the existing Firestore project. Product photos can be uploaded to Firebase Storage; the console does not use a custom API server.

## Start the console

1. From Windows, run `admin/start-console.bat`.
2. Sign in with an email/password Firebase Auth account that has been granted the admin role.
3. The script serves the admin folder at `http://127.0.0.1:8765` using the included Node server so browser module imports and Firebase Auth work; it does not run a business backend. Do not open `index.html` directly as a `file:///` URL.

## Grant the first admin

1. Enable Email/Password in Firebase Authentication and create the operator account.
2. In Firestore, create `admins/{AUTH_UID}` with `active: true` and optionally `name: "Warehouse Admin"`.
3. The console checks this role on sign-in. A `users/{AUTH_UID}` document with `role: "admin"` is also recognized for compatibility.
4. Configure Firestore Security Rules to require that same admin role for management writes. A role check in browser code is only a user-interface gate; it is not database security.

This workspace did not contain a Firestore rules file, and rules cannot be safely inferred from app code alone. Add the admin check to the project's existing rules before using the console for live inventory writes. Do not replace existing app rules without reviewing the retailer app's read, order, profile, and receipt flows.

## Managed collections

- `products`: catalog details, product visibility, size runs, SKU, pairs per set, per-variant price, reorder point, and stock by warehouse.
- `warehouses`: warehouse locations, activity state, and operator details.
- `stock_movements`: receipt, adjustment, order reservation, and cancellation-return ledger.
- `orders`: retailer and payment review, fulfillment state, carrier, tracking URL/reference, vehicle/driver, and customer-facing delivery note.
- `store_config/commerce`: banners, home display settings, app appearance tokens, categories, brands, delivery settings, retailer offers, the ordered `trendingProductIds` selection, and the ordered `womenPickProductIds` selection managed from the Trending Products and Women’s Picks pages.
- `coupons/{CODE}`: active window, discount, minimum order, redemption limit/count, and allowed retailer UIDs.
- `users`: retailer account summaries for support and operations.

## Inventory behavior

Tracked products can have multiple size runs and warehouse balances. Configure pairs per box on each size run; opening balances and receipts are entered in boxes and converted into sellable sets (for example, 10 boxes × 36 pairs ÷ 6 pairs per set = 60 sets). The retailer app displays boxes and sets, limits add-to-cart quantity to available sets, and reserves stock in the same Firestore transaction that creates an order. The reservation records which warehouses supplied the sets. Cancelling from the console returns those reserved sets and writes a ledger entry. A receipt can also apply a new M.R.P. per pair to the product and size run. Legacy products remain untracked until the operator enables inventory tracking and enters opening balances.

For CSV import/export, use the Inventory or Products pages. Add a product image by choosing a file (up to 10 MB); the console resizes it to at most 1200 px and compresses it before upload to Firebase Storage. You can also paste a public HTTPS image URL. Firebase Storage rules must allow authenticated admins to write under `products/{productId}/`. The Products page offers a one-time migration that resizes and compresses existing base64 product photos before moving them out of Firestore, plus a search-index builder for existing products. The app uses that token index to search the full catalog without downloading every product. New and edited products keep their search tokens up to date automatically.

## Demand lists

The Print demand list page creates customer checklists from catalog articles or manually entered items. Lists are stored in the current browser's local storage on this PC, can be edited later, and print with FootwearKart.com, recipient, customer name, requested quantities, found checkboxes, and found quantities. Demand lists do not read or change stock balances.

## Data / rules considerations

The console uses the Firebase project config already present in the mobile client. Firebase client config is public application configuration, not a secret. Protect business data with Firestore Security Rules and restrict admin accounts in Firebase Authentication. Review the project's existing rules and grant admin writes to `products`, `warehouses`, `stock_movements`, `orders`, `coupons`, and `store_config/commerce` only as required by the corresponding workflows.

The mobile app supports live storefront appearance settings for the page background, home banner, announcement, tagline, and visibility of the main home sections. A Play Store update is still needed for new screen behavior or new app code; content and supported appearance settings update from Firestore.
