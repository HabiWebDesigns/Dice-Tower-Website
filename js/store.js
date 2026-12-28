/* Frontend-only shop demo. Connect these UI flows to a trusted backend before accepting real orders. */
(function () {
  "use strict";

  const CART_STORAGE_KEY = "dragons-trove-store-cart-v1";
  const SHIPPING_FEE = 150;
  let products = [];
  let categories = [{ id: "all", label: "All products" }];
  const productById = new Map();
  const cart = new Map();
  const productGrid = document.getElementById("productGrid");
  const productStatus = document.getElementById("productStatus");
  const productSearch = document.getElementById("productSearch");
  const productCategories = document.getElementById("productCategories");
  const productDialog = document.getElementById("productDialog");
  const cartDialog = document.getElementById("cartDialog");
  const checkoutView = document.getElementById("checkoutView");
  const confirmationView = document.getElementById("confirmationView");
  const catalogView = document.getElementById("catalogView");
  const retryProducts = document.getElementById("retryProducts");
  let activeCategory = "all";
  let checkoutItems = [];
  let feedState = "loading";
  let feedErrorMessage = "";
  let productsLoaded = false;

  const money = amount => "\u20B1" + Number(amount).toLocaleString("en-PH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
  const lineKey = (id, variant) => id + "::" + (variant || "");
  const productVariant = product => product.variants && product.variants.length ? product.variants[0] : "";

  function cartQuantityFor(productId) {
    let quantity = 0;
    cart.forEach(line => {
      if (line.id === productId) quantity += line.quantity;
    });
    return quantity;
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function readCart(serialized) {
    if (!serialized) return [];
    try {
      const parsed = JSON.parse(serialized);
      if (!Array.isArray(parsed)) throw new Error("The saved cart is not a list.");
      const restored = new Map();
      const restoredTotals = new Map();
      parsed.forEach(line => {
        if (!line || typeof line.id !== "string") return;
        const product = productById.get(line.id);
        const quantity = Number(line.quantity);
        const variant = typeof line.variant === "string" ? line.variant : "";
        if (!product || product.stock < 1 || product.price === null ||
            !Number.isInteger(quantity) || quantity < 1) return;
        if (product.variants && product.variants.length && !product.variants.includes(variant)) return;
        if ((!product.variants || !product.variants.length) && variant) return;
        const key = lineKey(product.id, variant);
        const remainingStock = product.stock - (restoredTotals.get(product.id) || 0);
        if (remainingStock < 1) return;
        const allowedQuantity = Math.min(quantity, remainingStock);
        const current = restored.get(key) || { id: product.id, variant, quantity: 0 };
        current.quantity += allowedQuantity;
        restored.set(key, current);
        restoredTotals.set(product.id, (restoredTotals.get(product.id) || 0) + allowedQuantity);
      });
      return Array.from(restored.values());
    } catch (error) {
      console.warn("Could not read the saved shop cart. Starting with an empty cart.", error);
      return [];
    }
  }

  function persistCart() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(Array.from(cart.values())));
    } catch (error) {
      console.warn("Could not save the shop cart in this browser.", error);
    }
  }

  function loadCart(serialized) {
    cart.clear();
    readCart(serialized).forEach(line => cart.set(lineKey(line.id, line.variant), line));
    renderCart();
  }

  function getSavedCart() {
    try {
      return localStorage.getItem(CART_STORAGE_KEY);
    } catch (error) {
      console.warn("Could not read the saved shop cart from this browser.", error);
      return null;
    }
  }

  function currentCount() {
    let count = 0;
    cart.forEach(line => { count += line.quantity; });
    return count;
  }

  function getCartLines() {
    return Array.from(cart.values()).map(line => ({
      product: productById.get(line.id),
      variant: line.variant,
      quantity: line.quantity
    })).filter(line => line.product);
  }

  function renderCategories() {
    productCategories.replaceChildren();
    categories.forEach(category => {
      const button = makeElement("button", "store-category", category.label);
      button.type = "button";
      button.dataset.category = category.id;
      button.disabled = feedState === "loading";
      button.setAttribute("aria-pressed", String(activeCategory === category.id));
      productCategories.appendChild(button);
    });
  }

  function productImage(product, className) {
    const image = document.createElement("img");
    image.className = className || "store-product-image";
    image.src = product.image || "images/Dragons-Trove-mark.png";
    image.alt = product.image ? "" : product.name + " image not provided by the inventory sheet";
    image.loading = "lazy";
    if (!product.image) image.classList.add("is-placeholder");
    image.addEventListener("error", function onImageError() {
      image.removeEventListener("error", onImageError);
      image.src = "images/Dragons-Trove-mark.png";
      image.alt = "Dragons Trove dragon emblem";
      image.classList.add("is-placeholder");
      const art = image.closest(".store-product-art, .store-detail-art");
      if (art && !art.querySelector(".store-image-placeholder")) {
        art.appendChild(makeElement("span", "store-image-placeholder", "Product image unavailable"));
      }
    });
    return image;
  }

  function renderProducts() {
    if (feedState === "loading") {
      productGrid.replaceChildren();
      document.getElementById("productCount").textContent = "";
      productStatus.textContent = "Loading the published product inventory...";
      return;
    }
    if (feedState === "error") {
      productGrid.replaceChildren();
      document.getElementById("productCount").textContent = "0 products";
      productStatus.textContent = "Unable to load published inventory: " + feedErrorMessage +
        " No sample products are being shown.";
      return;
    }
    if (!products.length) {
      productGrid.replaceChildren();
      document.getElementById("productCount").textContent = "0 products";
      productStatus.textContent = "There are no active products in the published inventory.";
      return;
    }

    const query = productSearch.value.trim().toLocaleLowerCase();
    const shown = products.filter(product => {
      const categoryMatches = activeCategory === "all" ||
        (activeCategory === "featured" ? product.featured : product.categoryId === activeCategory);
      const searchMatches = !query || [
        product.name, product.category, product.description, product.condition
      ].join(" ").toLocaleLowerCase().includes(query);
      return categoryMatches && searchMatches;
    });

    productGrid.replaceChildren();
    document.getElementById("productCount").textContent =
      shown.length + (shown.length === 1 ? " product" : " products");
    productStatus.textContent = shown.length
      ? "Showing " + shown.length + " of " + products.length + " active products from the inventory sheet."
      : "No products match your search. Try a different category or search term.";

    shown.forEach(product => {
      const stocked = product.stock > 0;
      const purchasable = stocked && product.price !== null;
      const card = makeElement("article", "store-product-card" + (stocked ? "" : " is-out-of-stock"));
      card.dataset.productId = product.id;
      const art = makeElement("div", "store-product-art");
      const imageButton = makeElement("button", "store-product-image-link");
      imageButton.type = "button";
      imageButton.dataset.shopAction = "details";
      imageButton.dataset.productId = product.id;
      imageButton.setAttribute("aria-label", "View details for " + product.name);
      imageButton.appendChild(productImage(product));
      art.appendChild(imageButton);
      if (!product.image) art.appendChild(makeElement("span", "store-image-placeholder", "Image not provided"));

      if (product.originalPrice !== null && product.price !== null && product.originalPrice > product.price) {
        art.appendChild(makeElement("span", "store-badge sale", "Sale"));
      } else if (product.featured) {
        art.appendChild(makeElement("span", "store-badge", "Featured"));
      }
      if (!stocked) art.appendChild(makeElement("span", "store-badge sold-out", "Out of stock"));
      else if (product.price === null) art.appendChild(makeElement("span", "store-badge price-missing", "Price unavailable"));

      const info = makeElement("div", "store-product-info");
      info.appendChild(makeElement("p", "store-product-category", product.category));
      const name = makeElement("h2", "store-product-name");
      const nameButton = makeElement("button", "", product.name);
      nameButton.type = "button";
      nameButton.dataset.shopAction = "details";
      nameButton.dataset.productId = product.id;
      name.appendChild(nameButton);
      info.appendChild(name);
      info.appendChild(makeElement("p", "store-product-description",
        product.description || "Description not provided in inventory sheet."));
      info.appendChild(makeElement("p", "store-product-stock" + (stocked ? "" : " out"),
        stocked ? product.stock + " in stock (sheet)" : "Out of stock"));

      const price = makeElement("p", "store-product-price",
        product.price === null ? "Price unavailable" : money(product.price));
      if (product.price === null) price.classList.add("is-unavailable");
      if (product.originalPrice !== null && product.price !== null && product.originalPrice > product.price) {
        price.appendChild(makeElement("del", "", money(product.originalPrice)));
      }
      info.appendChild(price);

      const actions = makeElement("div", "store-product-actions");
      const addButton = makeElement("button", "store-button", "Add to cart");
      addButton.type = "button";
      addButton.dataset.shopAction = "add";
      addButton.dataset.productId = product.id;
      addButton.disabled = !purchasable || cartQuantityFor(product.id) >= product.stock;
      const buyButton = makeElement("button", "store-button store-button-primary", "Buy now");
      buyButton.type = "button";
      buyButton.dataset.shopAction = "buy";
      buyButton.dataset.productId = product.id;
      buyButton.disabled = !purchasable;
      actions.append(addButton, buyButton);
      info.appendChild(actions);
      card.append(art, info);
      productGrid.appendChild(card);
    });
  }

  function setCartMessage(message) {
    productStatus.textContent = message;
  }

  function addToCart(product, variant, quantity) {
    if (!product || product.stock < 1) {
      setCartMessage("That item is out of stock and cannot be added.");
      return false;
    }
    if (product.price === null) {
      setCartMessage("A price is missing from the inventory sheet, so this item cannot be added.");
      return false;
    }
    if (product.variants && product.variants.length && !product.variants.includes(variant)) {
      setCartMessage("Choose an available option before adding this item.");
      return false;
    }
    const key = lineKey(product.id, variant);
    const current = cart.get(key);
    const nextQuantity = (current ? current.quantity : 0) + quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || cartQuantityFor(product.id) + quantity > product.stock) {
      setCartMessage("Only " + Math.max(0, product.stock - cartQuantityFor(product.id)) +
        " more " + product.name + " available in the inventory sheet.");
      return false;
    }
    cart.set(key, { id: product.id, variant: variant || "", quantity: nextQuantity });
    persistCart();
    renderCart();
    renderProducts();
    setCartMessage(product.name + " added to your cart.");
    return true;
  }

  function renderCart() {
    const lines = getCartLines();
    const count = currentCount();
    const subtotal = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
    document.getElementById("storeCartCount").textContent = String(count);
    document.getElementById("openStoreCart").setAttribute("aria-label",
      "Open cart, " + count + (count === 1 ? " item" : " items"));
    document.getElementById("storeCartLines").replaceChildren();
    document.getElementById("storeCartEmpty").hidden = lines.length > 0;
    document.getElementById("storeCartTotal").textContent = money(subtotal);
    document.getElementById("cartCheckout").disabled = lines.length === 0;

    lines.forEach(line => {
      const { product, variant, quantity } = line;
      const row = makeElement("article", "store-cart-line");
      const image = productImage(product, "store-cart-line-image");
      image.alt = product.name;
      row.appendChild(image);
      const main = makeElement("div", "store-cart-line-main");
      main.appendChild(makeElement("span", "store-cart-line-name", product.name));
      if (variant) main.appendChild(makeElement("span", "store-cart-line-variant", variant));
      main.appendChild(makeElement("span", "store-cart-line-unit", money(product.price) + " each"));
      const controls = makeElement("div", "store-cart-line-controls");
      const decrease = makeElement("button", "store-qty-button", "\u2212");
      decrease.type = "button";
      decrease.dataset.shopAction = "quantity";
      decrease.dataset.delta = "-1";
      decrease.dataset.key = lineKey(product.id, variant);
      decrease.setAttribute("aria-label", "Decrease " + product.name + " quantity");
      decrease.disabled = quantity <= 1;
      const amount = makeElement("span", "store-qty-value", String(quantity));
      amount.setAttribute("aria-label", "Quantity " + quantity);
      const increase = makeElement("button", "store-qty-button", "+");
      increase.type = "button";
      increase.dataset.shopAction = "quantity";
      increase.dataset.delta = "1";
      increase.dataset.key = lineKey(product.id, variant);
      increase.setAttribute("aria-label", "Increase " + product.name + " quantity");
      increase.disabled = cartQuantityFor(product.id) >= product.stock;
      const remove = makeElement("button", "store-remove-button", "Remove");
      remove.type = "button";
      remove.dataset.shopAction = "remove";
      remove.dataset.key = lineKey(product.id, variant);
      remove.setAttribute("aria-label", "Remove " + product.name + " from cart");
      controls.append(decrease, amount, increase, remove);
      main.appendChild(controls);
      row.append(main, makeElement("strong", "store-cart-line-subtotal", money(product.price * quantity)));
      document.getElementById("storeCartLines").appendChild(row);
    });
  }

  function showDialog(dialog) {
    if (!dialog.open) dialog.showModal();
  }

  function renderDetails(product) {
    const detail = document.getElementById("productDetail");
    detail.replaceChildren();
    const art = makeElement("div", "store-detail-art");
    art.appendChild(productImage(product, "store-detail-image"));
    if (!product.image) art.appendChild(makeElement("span", "store-image-placeholder", "Image not provided"));
    const copy = makeElement("div", "store-detail-copy");
    copy.appendChild(makeElement("p", "store-kicker", product.category));
    copy.appendChild(makeElement("h2", "", product.name));
    copy.lastElementChild.id = "detailName";
    copy.appendChild(makeElement("p", "", product.description || "Description not provided in inventory sheet."));
    copy.appendChild(makeElement("p", "store-detail-stock" + (product.stock ? "" : " out"),
      product.stock ? product.stock + " in stock (sheet; not reserved)" : "Out of stock"));
    if (product.condition) {
      copy.appendChild(makeElement("p", "store-detail-condition", "Condition: " + product.condition));
    }
    const price = makeElement("p", "store-detail-price",
      product.price === null ? "Price unavailable" : money(product.price));
    if (product.originalPrice !== null && product.price !== null && product.originalPrice > product.price) {
      price.appendChild(makeElement("del", "", money(product.originalPrice)));
    }
    copy.appendChild(price);
    if (product.price === null) {
      copy.appendChild(makeElement("p", "store-detail-price-note",
        "Add a price to this product in the inventory sheet before accepting orders."));
    }
    let variantSelect = null;
    if (product.variants && product.variants.length) {
      const field = makeElement("div", "store-detail-variant");
      const label = makeElement("label", "", "Choose an option");
      label.htmlFor = "detailVariant";
      variantSelect = document.createElement("select");
      variantSelect.id = "detailVariant";
      variantSelect.name = "variant";
      product.variants.forEach(variant => {
        const option = makeElement("option", "", variant);
        option.value = variant;
        variantSelect.appendChild(option);
      });
      field.append(label, variantSelect);
      copy.appendChild(field);
    }
    const qtyField = makeElement("div", "store-detail-quantity");
    const qtyLabel = makeElement("label", "", "Quantity");
    qtyLabel.htmlFor = "detailQuantity";
    const quantity = document.createElement("input");
    quantity.type = "number";
    quantity.id = "detailQuantity";
    quantity.min = "1";
    quantity.max = String(product.stock);
    quantity.value = product.stock ? "1" : "0";
    quantity.required = true;
    quantity.disabled = !product.stock || product.price === null;
    qtyField.append(qtyLabel, quantity);
    copy.appendChild(qtyField);
    const actions = makeElement("div", "store-detail-actions");
    const addButton = makeElement("button", "store-button", "Add to cart");
    addButton.type = "button";
    addButton.disabled = product.stock < 1 || product.price === null || cartQuantityFor(product.id) >= product.stock;
    addButton.addEventListener("click", () => {
      const amount = Number(quantity.value);
      const availableToAdd = Math.max(0, product.stock - cartQuantityFor(product.id));
      if (!Number.isInteger(amount) || amount < 1 || amount > availableToAdd) {
        quantity.setCustomValidity("You can add up to " + availableToAdd + " more to your cart.");
        quantity.reportValidity();
        return;
      }
      quantity.setCustomValidity("");
      if (addToCart(product, variantSelect ? variantSelect.value : "", amount)) productDialog.close();
    });
    quantity.addEventListener("input", () => quantity.setCustomValidity(""));
    const buyButton = makeElement("button", "store-button store-button-primary", "Buy now");
    buyButton.type = "button";
    buyButton.disabled = !product.stock || product.price === null;
    buyButton.addEventListener("click", () => {
      const amount = Number(quantity.value);
      if (!Number.isInteger(amount) || amount < 1 || amount > product.stock) {
        quantity.setCustomValidity("Choose a quantity between 1 and " + product.stock + ".");
        quantity.reportValidity();
        return;
      }
      quantity.setCustomValidity("");
      productDialog.close();
      beginCheckout([{
        id: product.id,
        variant: variantSelect ? variantSelect.value : "",
        quantity: amount
      }]);
    });
    actions.append(addButton, buyButton);
    copy.appendChild(actions);
    detail.append(art, copy);
  }

  function setCatalogVisible(visible) {
    catalogView.hidden = !visible;
    checkoutView.hidden = true;
    confirmationView.hidden = true;
  }

  function beginCheckout(lines) {
    const quantitiesByProduct = new Map();
    lines.forEach(line => {
      quantitiesByProduct.set(line.id, (quantitiesByProduct.get(line.id) || 0) + line.quantity);
    });
    const cleanLines = lines.filter(line => {
      const product = productById.get(line.id);
      return product && product.price !== null && product.stock >= quantitiesByProduct.get(line.id) && line.quantity > 0 &&
        (!(product.variants && product.variants.length) || product.variants.includes(line.variant));
    });
    if (!cleanLines.length || cleanLines.length !== lines.length) {
      setCartMessage("Some items are no longer available at the quantities shown in the inventory sheet. Please review your cart.");
      renderCart();
      return;
    }
    checkoutItems = cleanLines.map(line => ({ ...line }));
    if (cartDialog.open) cartDialog.close();
    catalogView.hidden = true;
    confirmationView.hidden = true;
    checkoutView.hidden = false;
    renderCheckoutSummary();
    document.getElementById("checkoutError").textContent = "";
    checkoutView.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("checkoutTitle").focus({ preventScroll: true });
  }

  function renderCheckoutSummary() {
    const linesElement = document.getElementById("checkoutLines");
    linesElement.replaceChildren();
    const subtotal = checkoutItems.reduce((sum, line) => {
      return sum + productById.get(line.id).price * line.quantity;
    }, 0);
    checkoutItems.forEach(line => {
      const product = productById.get(line.id);
      const row = makeElement("div", "store-summary-line");
      const name = product.name + (line.variant ? " — " + line.variant : "");
      row.append(
        makeElement("span", "store-summary-line-name", name),
        makeElement("span", "store-summary-line-qty", "Quantity: " + line.quantity),
        makeElement("span", "store-summary-line-amount", money(product.price * line.quantity))
      );
      linesElement.appendChild(row);
    });
    const shipping = checkoutItems.length ? SHIPPING_FEE : 0;
    document.getElementById("checkoutSubtotal").textContent = money(subtotal);
    document.getElementById("checkoutShipping").textContent = money(shipping);
    document.getElementById("checkoutTotal").textContent = money(subtotal + shipping);
  }

  function makeReference() {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    return "DT-DEMO-" + Date.now().toString(36).toUpperCase() + "-" + suffix;
  }

  function showConfirmation(customer) {
    const lines = document.getElementById("confirmationLines");
    lines.replaceChildren();
    let subtotal = 0;
    checkoutItems.forEach(line => {
      const product = productById.get(line.id);
      const amount = product.price * line.quantity;
      subtotal += amount;
      const description = product.name + (line.variant ? " — " + line.variant : "") + " × " + line.quantity;
      lines.appendChild(makeElement("p", "store-confirmation-line", description + " — " + money(amount)));
    });
    const total = subtotal + (checkoutItems.length ? SHIPPING_FEE : 0);
    document.getElementById("confirmationReference").textContent = makeReference();
    document.getElementById("confirmationTotal").textContent = money(total);
    const customerSummary = document.getElementById("confirmationCustomer");
    customerSummary.replaceChildren();
    [
      ["Full name", customer.name],
      ["Email", customer.email],
      ["Contact number", customer.phone],
      ["Shipping address", customer.address],
      ["City / Municipality", customer.city],
      ["Province", customer.province],
      ["Postal code", customer.postal],
      ["Delivery instructions", customer.instructions || "None"]
    ].forEach(([label, value]) => {
      customerSummary.append(makeElement("dt", "", label), makeElement("dd", "", value));
    });
    catalogView.hidden = true;
    checkoutView.hidden = true;
    confirmationView.hidden = false;
    confirmationView.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("confirmationTitle").focus({ preventScroll: true });
  }

  async function loadProducts() {
    feedState = "loading";
    productsLoaded = false;
    retryProducts.hidden = true;
    retryProducts.disabled = true;
    document.getElementById("storeFeedNotice").textContent =
      "Loading the live product catalogue from the inventory sheet...";
    renderCategories();
    renderProducts();

    try {
      const catalog = await window.StoreProductService.loadProducts();
      products = catalog.products;
      categories = catalog.categories;
      productById.clear();
      products.forEach(product => productById.set(product.id, product));
      activeCategory = "all";
      feedState = "ready";
      feedErrorMessage = "";
      productsLoaded = true;
      loadCart(getSavedCart());
      persistCart();
      renderCategories();

      const missingPrices = products.filter(product => product.price === null).length;
      const missingImages = products.filter(product => !product.image).length;
      const notes = [];
      if (missingPrices) notes.push(missingPrices + " product" + (missingPrices === 1 ? " has" : "s have") + " no price and cannot be purchased");
      if (missingImages) notes.push(missingImages + " product" + (missingImages === 1 ? " has" : "s have") + " no image in the sheet");
      notes.push("Stock is not reserved; checkout is a frontend demo and does not submit orders");
      document.getElementById("storeFeedNotice").textContent =
        "Live Google Sheets inventory loaded: " + products.length + " active products. " + notes.join(". ");
      renderProducts();
    } catch (error) {
      console.error("Could not load the published product inventory.", error);
      products = [];
      categories = [{ id: "all", label: "All products" }];
      productById.clear();
      activeCategory = "all";
      feedState = "error";
      feedErrorMessage = error instanceof Error ? error.message : String(error);
      renderCategories();
      renderCart();
      renderProducts();
      document.getElementById("storeFeedNotice").textContent =
        "The live product feed is unavailable. No sample products are substituted. Use the retry button to try again.";
      retryProducts.hidden = false;
    } finally {
      retryProducts.disabled = false;
    }
  }

  renderCategories();
  renderProducts();
  loadProducts();

  retryProducts.addEventListener("click", loadProducts);
  productCategories.addEventListener("click", event => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    activeCategory = button.dataset.category;
    renderCategories();
    renderProducts();
  });
  productSearch.addEventListener("input", renderProducts);
  productGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-shop-action]");
    if (!button) return;
    const product = productById.get(button.dataset.productId);
    if (!product) return;
    if (button.dataset.shopAction === "details") {
      renderDetails(product);
      showDialog(productDialog);
    } else if (button.dataset.shopAction === "add") {
      addToCart(product, productVariant(product), 1);
    } else if (button.dataset.shopAction === "buy") {
      beginCheckout([{ id: product.id, variant: productVariant(product), quantity: 1 }]);
    }
  });
  document.getElementById("openStoreCart").addEventListener("click", () => {
    renderCart();
    showDialog(cartDialog);
  });
  document.getElementById("storeCartLines").addEventListener("click", event => {
    const button = event.target.closest("[data-shop-action]");
    if (!button) return;
    const line = cart.get(button.dataset.key);
    if (!line) return;
    if (button.dataset.shopAction === "remove") {
      cart.delete(button.dataset.key);
    } else if (button.dataset.shopAction === "quantity") {
      const product = productById.get(line.id);
      const nextQuantity = line.quantity + Number(button.dataset.delta);
      if (nextQuantity < 1 || cartQuantityFor(product.id) + Number(button.dataset.delta) > product.stock) return;
      line.quantity = nextQuantity;
    }
    persistCart();
    renderCart();
    renderProducts();
  });
  document.getElementById("cartCheckout").addEventListener("click", () => {
    beginCheckout(getCartLines().map(line => ({
      id: line.product.id, variant: line.variant, quantity: line.quantity
    })));
  });
  document.querySelectorAll("[data-close-dialog]").forEach(button => {
    button.addEventListener("click", () => button.closest("dialog").close());
  });
  document.getElementById("backToCatalog").addEventListener("click", () => {
    setCatalogVisible(true);
    catalogView.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.getElementById("checkoutForm").addEventListener("submit", event => {
    event.preventDefault();
    const quantitiesByProduct = new Map();
    checkoutItems.forEach(line => {
      quantitiesByProduct.set(line.id, (quantitiesByProduct.get(line.id) || 0) + line.quantity);
    });
    const unavailable = checkoutItems.some(line => {
      const product = productById.get(line.id);
      return !product || product.price === null || quantitiesByProduct.get(line.id) > product.stock || product.stock < 1 ||
        (product.variants && product.variants.length && !product.variants.includes(line.variant));
    });
    if (unavailable) {
      document.getElementById("checkoutError").textContent =
        "A selected product, price, or quantity is no longer available in the inventory sheet. Return to the shop and review your items.";
      return;
    }
    const formData = new FormData(event.currentTarget);
    showConfirmation({
      name: String(formData.get("name") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      address: String(formData.get("address") || "").trim(),
      city: String(formData.get("city") || "").trim(),
      province: String(formData.get("province") || "").trim(),
      postal: String(formData.get("postal") || "").trim(),
      instructions: String(formData.get("instructions") || "").trim()
    });
  });
  document.getElementById("returnToShop").addEventListener("click", () => {
    setCatalogVisible(true);
    catalogView.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  window.addEventListener("storage", event => {
    if (event.key === CART_STORAGE_KEY && productsLoaded) loadCart(event.newValue);
  });

  const navToggle = document.querySelector(".nav-toggle");
  const nav = document.getElementById("site-nav");
  function setNavOpen(open) {
    nav.classList.toggle("open", open);
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
  navToggle.addEventListener("click", () => setNavOpen(navToggle.getAttribute("aria-expanded") !== "true"));
  nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => setNavOpen(false)));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") setNavOpen(false);
  });
})();
