# Dice-Tower-Website
Dice-Tower-Website

## Shop inventory

The Shop page reads its product catalogue from the published CSV configured in `js/store-products.js`. Maintain products in the linked Google Sheet: rows with `status` set to `active` are shown, categories are generated from the sheet, and stock is displayed as published. Prices are formatted in PHP; products without a `price` cannot be added to a cart, and products without an `image_url` use a clearly marked placeholder.

The page refreshes the feed when it loads. The public CSV is read-only: it does not reserve or deduct stock, take payment, or submit orders. The checkout confirmation is a local demo; real order processing requires a secure backend.
