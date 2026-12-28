/* Published Google Sheets product feed and mapping into the shop's product model. */
(function () {
  "use strict";

  const PRODUCT_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRFvI6384mdUYDW0E5kklz62EXoCqN1_XGFe4Nh3MnjOTrvterLEI9wL4ArqH1esD_u5haE-bgqkU82/pub?gid=336388812&single=true&output=csv";
  const REQUIRED_COLUMNS = [
    "product_id", "name", "description", "category", "price", "original_price",
    "stock", "image_url", "featured", "condition", "status"
  ];

  function parseCsv(text) {
    const records = [];
    let record = [];
    let field = "";
    let quoted = false;

    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (quoted) {
        if (character === '"' && text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else if (character === '"') {
          quoted = false;
        } else {
          field += character;
        }
      } else if (character === '"' && field.length === 0) {
        quoted = true;
      } else if (character === ",") {
        record.push(field);
        field = "";
      } else if (character === "\r" || character === "\n") {
        if (character === "\r" && text[index + 1] === "\n") index += 1;
        record.push(field);
        if (record.some(value => value.trim() !== "")) records.push(record);
        record = [];
        field = "";
      } else {
        field += character;
      }
    }

    if (quoted) throw new Error("The product CSV contains an unterminated quoted field.");
    record.push(field);
    if (record.some(value => value.trim() !== "")) records.push(record);
    if (!records.length) throw new Error("The product CSV is empty.");

    const headers = records[0].map((header, index) =>
      (index === 0 ? header.replace(/^\uFEFF/, "") : header).trim().toLowerCase());
    const missingColumns = REQUIRED_COLUMNS.filter(column => !headers.includes(column));
    if (missingColumns.length) {
      throw new Error("The product CSV is missing required columns: " + missingColumns.join(", ") + ".");
    }
    if (new Set(headers).size !== headers.length) {
      throw new Error("The product CSV contains duplicate column names.");
    }

    return records.slice(1).map((cells, index) => {
      const row = {};
      headers.forEach((header, column) => {
        row[header] = (cells[column] || "").trim();
      });
      row._rowNumber = index + 2;
      return row;
    });
  }

  function parsePrice(value, fieldName, productId) {
    if (!value) return null;
    const normalized = value.replace(/[,\s\u20B1]/g, "");
    const amount = Number(normalized);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error("Product " + productId + " has an invalid " + fieldName + " value.");
    }
    return amount;
  }

  function parseStock(value, productId) {
    const stock = Number(value);
    if (value === "" || !Number.isInteger(stock) || stock < 0) {
      throw new Error("Product " + productId + " has an invalid stock value.");
    }
    return stock;
  }

  function parseFeatured(value, productId) {
    if (/^(true|1|yes)$/i.test(value)) return true;
    if (/^(false|0|no)?$/i.test(value)) return false;
    throw new Error("Product " + productId + " has an invalid featured value.");
  }

  function parseImageUrl(value, productId) {
    if (!value) return "";
    let url;
    try {
      url = new URL(value, document.baseURI);
    } catch (error) {
      throw new Error("Product " + productId + " has an invalid image_url value.");
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("Product " + productId + " has an unsupported image_url protocol.");
    }
    return value;
  }

  function categoryId(label) {
    const slug = label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return "category-" + (slug || "uncategorized");
  }

  function buildCategories(products) {
    const unique = new Map();
    products.forEach(product => {
      const key = product.category.toLocaleLowerCase();
      if (!unique.has(key)) unique.set(key, product.category);
    });

    const categories = [{ id: "all", label: "All products" }];
    if (products.some(product => product.featured)) {
      categories.push({ id: "featured", label: "Featured" });
    }
    const usedIds = new Set(categories.map(category => category.id));
    unique.forEach((label, key) => {
      const base = categoryId(label);
      let id = base;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = base + "-" + suffix;
        suffix += 1;
      }
      usedIds.add(id);
      categories.push({ id, label });
      products.forEach(product => {
        if (product.category.toLocaleLowerCase() === key) product.categoryId = id;
      });
    });
    return categories;
  }

  function mapProduct(row) {
    const productId = row.product_id.trim();
    if (!productId || !row.name.trim()) {
      throw new Error("Product CSV row " + row._rowNumber + " is missing a product_id or name.");
    }

    const category = row.category || "Uncategorized";
    return {
      id: productId,
      name: row.name.trim(),
      description: row.description,
      category,
      categoryId: categoryId(category),
      price: parsePrice(row.price, "price", productId),
      originalPrice: parsePrice(row.original_price, "original_price", productId),
      stock: parseStock(row.stock, productId),
      image: parseImageUrl(row.image_url, productId),
      featured: parseFeatured(row.featured, productId),
      condition: row.condition,
      status: row.status.trim().toLowerCase()
    };
  }

  async function loadProducts() {
    const response = await fetch(PRODUCT_CSV_URL, {
      cache: "no-cache",
      headers: { Accept: "text/csv" }
    });
    if (!response.ok) {
      throw new Error("The product feed returned HTTP " + response.status + ".");
    }

    const rows = parseCsv(await response.text());
    const activeRows = rows.filter(row => row.status.trim().toLowerCase() === "active");
    const products = activeRows.map(mapProduct);
    const ids = new Set();
    products.forEach(product => {
      if (ids.has(product.id)) throw new Error("The product feed contains duplicate product_id " + product.id + ".");
      ids.add(product.id);
    });
    return { products, categories: buildCategories(products) };
  }

  window.StoreProductService = { loadProducts };
})();
