
// Added for XSS protection
function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return str.toString()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Cart Logic
let cart = [];

async function addToCart(productId, productName, productPrice, maxStock, productType = 'solid', unit = 'Pcs') {
    const existingItem = cart.find(item => item.id === productId);
    if (existingItem) {
        if (existingItem.qty >= existingItem.maxStock) {
            await Swal.fire(`Cannot add more. Only ${existingItem.maxStock} items available in stock.`);
            return;
        }
        existingItem.qty += 1;
    } else {
        if (maxStock <= 0) {
            await Swal.fire("This product is out of stock.");
            return;
        }

        let newItem = {
            id: productId,
            name: productName,
            price: productPrice,
            qty: 1,
            maxStock: maxStock,
            type: productType,
            unit: unit,
            packaging_type: productType === 'liquid' ? 'loose' : null,
            bottle_type: productType === 'liquid' ? 'Pharma Bottle' : null,
            bottle_count: productType === 'liquid' ? 1 : 0
        };

        cart.push(newItem);
    }
    renderCart();
}

// In-place DOM stock reduction without destroying/reloading catalog
function updateStockInDOM(soldItems) {
    if (!soldItems || !soldItems.length) return;
    soldItems.forEach(item => {
        const card = document.querySelector(`.product-card[data-product-id="${item.id}"]`);
        if (card) {
            let currentStock = parseFloat(card.dataset.stock) || 0;
            let newStock = Math.max(0, currentStock - (parseFloat(item.qty) || 1));
            card.dataset.stock = newStock;
            
            const stockEl = card.querySelector('.product-stock-display');
            if (stockEl) {
                if (newStock <= 0) {
                    stockEl.textContent = 'Out of Stock';
                    stockEl.style.color = '#E53E3E';
                    card.classList.add('out-of-stock-card');
                    card.style.opacity = '0.65';
                    card.style.cursor = 'not-allowed';
                    card.onclick = null;
                    const addBtn = card.querySelector('button');
                    if (addBtn) {
                        addBtn.disabled = true;
                        addBtn.className = 'btn btn-secondary btn-small';
                        addBtn.textContent = 'Out of Stock';
                        addBtn.onclick = null;
                    }
                } else if (newStock <= 5) {
                    stockEl.textContent = `Only ${newStock} left!`;
                    stockEl.style.color = 'var(--destructive)';
                    stockEl.style.fontWeight = 'bold';
                } else {
                    stockEl.textContent = `Stock: ${newStock}`;
                    stockEl.style.color = '#4A5568';
                    stockEl.style.fontWeight = 'normal';
                }
            }
        }
    });
}

// Prepend created bill to history sidebar instantly (0ms)
function prependBillToHistory(bill) {
    const container = document.getElementById('bill-history-container');
    if (!container) return;

    if (container.textContent.includes('No recent bills') || container.textContent.includes('Loading...')) {
        container.innerHTML = '';
    }

    const card = document.createElement('div');
    card.className = 'history-card';
    card.id = `history-bill-${bill.id}`;
    
    let itemsHtml = '';
    if (bill.items && bill.items.length > 0) {
        itemsHtml = `
            <div style="margin-top: 8px; border: 1px solid #E2E8F0; border-radius: 4px; overflow: hidden;">
                <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
                    <thead style="background-color: #EDF2F7; color: #4A5568;">
                        <tr>
                            <th style="padding: 4px 6px; text-align: left; border-bottom: 1px solid #E2E8F0;">Items</th>
                            <th style="padding: 4px 6px; text-align: center; border-bottom: 1px solid #E2E8F0;">Qty</th>
                            <th style="padding: 4px 6px; text-align: right; border-bottom: 1px solid #E2E8F0;">Rate</th>
                        </tr>
                    </thead>
                    <tbody>
        `;
        bill.items.forEach(item => {
            itemsHtml += `
                <tr style="border-bottom: 1px solid #EDF2F7;">
                    <td style="padding: 4px 6px; font-weight: 500;">${escapeHTML(item.name)}</td>
                    <td style="padding: 4px 6px; text-align: center;">${item.quantity}</td>
                    <td style="padding: 4px 6px; text-align: right;">₹${item.price.toFixed(2)}</td>
                </tr>
            `;
        });
        itemsHtml += `
                    </tbody>
                </table>
            </div>
        `;
    }

    card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
            <div>
                <span style="font-weight: 800; font-size: 14px; color: var(--primary);">Bill #${bill.bill_number || bill.id}</span>
                <span style="font-size: 11px; color: #718096; margin-left: 6px;">${bill.timestamp}</span>
            </div>
            <div style="text-align: right;">
                <div style="font-size: 14px; font-weight: 800; color: #2D3748;">₹${bill.final_amount.toFixed(2)}</div>
                <div style="font-size: 10px; color: #718096; text-transform: uppercase;">${bill.payment_mode}</div>
            </div>
        </div>
        ${itemsHtml}
        <div style="display: flex; gap: 8px; margin-top: 10px;">
            <button class="btn btn-secondary btn-small" style="flex: 1; padding: 4px 8px; font-size: 11px;" onclick="handlePrintFlow(${bill.id})">Reprint</button>
            <button class="btn btn-secondary btn-small" style="flex: 1; padding: 4px 8px; font-size: 11px;" onclick="revertBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">Edit</button>
            <button class="btn btn-destructive btn-small" style="flex: 1; padding: 4px 8px; font-size: 11px;" onclick="cancelBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">Cancel</button>
        </div>
    `;

    container.insertBefore(card, container.firstChild);
}

function updatePackaging(id, newPkg) {
    const item = cart.find(i => i.id === id);
    if (!item) return;
    item.packaging_type = newPkg;
    renderCart();
}

function updateBottleCount(id, count) {
    const item = cart.find(i => i.id === id);
    if (!item) return;
    item.bottle_count = parseInt(count) || 0;
    renderCart();
}

function updateBottleType(id, newBtlType) {
    const item = cart.find(i => i.id === id);
    if (!item) return;
    item.bottle_type = newBtlType;
    renderCart();
}

async function updateQty(productId, change) {
    const itemIndex = cart.findIndex(item => item.id === productId);
    if (itemIndex > -1) {
        const item = cart[itemIndex];
        if (change > 0 && item.qty >= item.maxStock) {
            await Swal.fire(`Cannot add more. Only ${item.maxStock} items available in stock.`);
            return;
        }
        item.qty += change;
        if (item.qty <= 0) {
            cart.splice(itemIndex, 1);
        }
        renderCart();
    }
}

function renderCart() {
    const cartItemsContainer = document.getElementById('cart-items');
    if (!cartItemsContainer) return; // Not on shop page

    cartItemsContainer.innerHTML = '';
    let total = 0;

    cart.forEach(item => {
        const itemTotal = item.price * item.qty;
        total += itemTotal;

        const cartItemEl = document.createElement('div');
        cartItemEl.className = 'cart-item';

        const step = item.type === 'liquid' ? 'any' : '1';

        let packagingHtml = '';

        cartItemEl.innerHTML = `
            <div style="display: flex; flex-direction: column; flex: 1;">
                <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; flex-wrap: wrap; gap: 8px;">
                    <div class="cart-item-info" style="flex: 1; min-width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                        <div class="cart-item-title" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHTML(item.name)}</div>
                        <div class="cart-item-price">₹${item.price.toFixed(2)}</div>
                    </div>
                    <div class="cart-item-controls">
                        <button class="btn btn-secondary btn-small" onclick="updateQty(${item.id}, -1)">-</button>
                        <input type="number" step="${step}" min="0.01" max="${item.maxStock}" value="${item.qty}" 
                            style="width: 45px; text-align: center; border: 1px solid #CBD5E0; border-radius: 4px; padding: 2px; height: 26px; outline: none; margin-bottom: 0;"
                            onchange="if(this.value > 0) { updateQty(${item.id}, this.value - ${item.qty}); } else { updateQty(${item.id}, -${item.qty}); }">
                        <button class="btn btn-secondary btn-small" onclick="updateQty(${item.id}, 1)">+</button>
                    </div>
                    <div style="font-weight: 600; min-width: 60px; text-align: right; margin-left: 8px;">
                        ₹${itemTotal.toFixed(2)}
                    </div>
                </div>
                ${packagingHtml}
            </div>
        `;
        cartItemEl.style.alignItems = 'flex-start';
        cartItemsContainer.appendChild(cartItemEl);
    });

    // Update totals
    const discountInput = document.getElementById('discount-input');
    const discount = parseFloat(discountInput ? discountInput.value : 0) || 0;
    const finalAmount = Math.max(0, total - discount);

    document.getElementById('cart-subtotal').textContent = `₹${total.toFixed(2)}`;
    document.getElementById('cart-final-total').textContent = `₹${finalAmount.toFixed(2)}`;
}

// Attach event listener to discount input
document.addEventListener('DOMContentLoaded', () => {
    const discountInput = document.getElementById('discount-input');
    if (discountInput) {
        discountInput.addEventListener('input', renderCart);
    }

    // Check for reverted bill data
    const revertCartStr = sessionStorage.getItem('revert_cart');
    const revertDiscountStr = sessionStorage.getItem('revert_discount');

    if (revertCartStr) {
        try {
            cart = JSON.parse(revertCartStr);
            if (discountInput && revertDiscountStr) {
                discountInput.value = revertDiscountStr;
            }
            renderCart();
        } catch (e) {
            console.error("Error loading reverted cart", e);
        }
        sessionStorage.removeItem('revert_cart');
        sessionStorage.removeItem('revert_discount');
    }
});

let isSubmittingBill = false;
async function submitBill() {
    if (isSubmittingBill) return;
    if (cart.length === 0) {
        await Swal.fire("Cart is empty!");
        return;
    }

    const submitBtn = document.getElementById('submit-bill-btn');
    const originalText = submitBtn ? submitBtn.innerHTML : '';

    const discount = parseFloat(document.getElementById('discount-input').value) || 0;
    const paymentMode = document.getElementById('payment-mode').value;

    const payload = {
        items: cart.map(item => ({ id: item.id, qty: item.qty, price: item.price, packaging_type: item.packaging_type, bottle_type: item.bottle_type, bottle_count: item.bottle_count || 0 })),
        discount: discount,
        payment_mode: paymentMode,
        shopkeeper_id: typeof ACTIVE_SHOPKEEPER_ID !== 'undefined' ? ACTIVE_SHOPKEEPER_ID : null
    };

    try {
        isSubmittingBill = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.style.opacity = '0.6';
            submitBtn.innerHTML = '⏳ Processing Bill...';
        }

        const response = await fetch('/api/bills', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (response.ok) {
            const soldItems = [...cart];
            // Clear cart & reset UI
            cart = [];
            renderCart();
            const discountInput = document.getElementById('discount-input');
            if (discountInput) discountInput.value = 0;

            // Instant in-place DOM stock reduction (0ms, no network refetch, no DOM destruction)
            updateStockInDOM(soldItems);

            // Prepend new bill to history sidebar
            if (data.bill) {
                prependBillToHistory(data.bill);
            } else {
                fetchBillHistory();
            }

            // Immediately trigger receipt display / auto-print (0ms latency with preloaded data!)
            handlePrintFlow(data.bill_id, data.bill);
        } else {
            await Swal.fire(data.detail || "Failed to create bill");
        }
    } catch (err) {
        await Swal.fire("Error connecting to server.");
        console.error(err);
    } finally {
        isSubmittingBill = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.style.opacity = '1';
            submitBtn.innerHTML = originalText || 'Confirm & Print Bill';
        }
    }
}

// --- Bill History Logic ---
async function fetchBillHistory() {
    const container = document.getElementById('bill-history-container');
    if (!container) return;

    const shopkeeperId = typeof ACTIVE_SHOPKEEPER_ID !== 'undefined' ? ACTIVE_SHOPKEEPER_ID : '';
    try {
        const response = await fetch(`/api/bills/history?shopkeeper_id=${shopkeeperId}`);
        const data = await response.json();

        if (response.ok) {
            container.innerHTML = '';
            if (data.bills.length === 0) {
                container.innerHTML = '<div style="text-align: center; color: #A0AEC0; margin-top: 20px; font-size: 14px;">No recent bills</div>';
                return;
            }

            data.bills.forEach(bill => {
                const card = document.createElement('div');
                card.className = 'history-card';
                if (bill.is_cancelled) {
                    card.style.opacity = '0.65';
                    card.style.borderLeft = '4px solid #E53E3E';
                    card.style.position = 'relative';
                }

                const badgeHtml = bill.is_cancelled
                    ? '<span style="background-color: #FFF5F5; color: #E53E3E; border: 1px solid #FEB2B2; font-size: 9px; padding: 2px 6px; border-radius: 4px; font-weight: 800; letter-spacing: 0.5px;">CANCELLED</span>'
                    : '';

                const priceStyle = bill.is_cancelled ? 'text-decoration: line-through; color: #A0AEC0;' : '';
                const titleStyle = bill.is_cancelled ? 'text-decoration: line-through; color: #718096;' : '';

                let itemsHtml = '';
                if (bill.items && bill.items.length > 0) {
                    itemsHtml = `
                        <div style="margin-top: 8px; border: 1px solid #E2E8F0; border-radius: 4px; overflow: hidden;">
                            <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
                                <thead style="background-color: #EDF2F7; color: #4A5568;">
                                    <tr>
                                        <th style="padding: 4px 6px; text-align: left; border-bottom: 1px solid #E2E8F0;">Items</th>
                                        <th style="padding: 4px 6px; text-align: center; border-bottom: 1px solid #E2E8F0;">Qty</th>
                                        <th style="padding: 4px 6px; text-align: right; border-bottom: 1px solid #E2E8F0;">Rate</th>
                                    </tr>
                                </thead>
                                <tbody>
                    `;
                    bill.items.forEach(item => {
                        let itemName = escapeHTML(item.name);
                        if (item.packaging_type && item.packaging_type !== 'loose') {
                            itemName += ` (${item.packaging_type})`;
                        } else if (item.packaging_type === 'loose') {
                            itemName += ` (loose)`;
                        }
                        itemsHtml += `
                                    <tr>
                                        <td style="padding: 4px 6px; border-bottom: 1px solid #E2E8F0;">${itemName}</td>
                                        <td style="padding: 4px 6px; text-align: center; border-bottom: 1px solid #E2E8F0;">${item.quantity}</td>
                                        <td style="padding: 4px 6px; text-align: right; border-bottom: 1px solid #E2E8F0;">${item.price.toFixed(2)}</td>
                                    </tr>
                        `;
                    });
                    itemsHtml += `
                                </tbody>
                            </table>
                        </div>
                    `;
                }

                const actionButtonsHtml = bill.is_cancelled ? `
                    <button class="btn btn-small" style="background-color: #718096; color: white; width: 100%; display: flex; align-items: center; justify-content: center; gap: 4px;" onclick="handlePrintFlow(${bill.id})">
                         Preview Void
                    </button>
                ` : `
                    <button class="btn btn-small" style="background-color: var(--primary); color: white; width: 100%; display: flex; align-items: center; justify-content: center; gap: 4px;" onclick="handlePrintFlow(${bill.id})">
                         Preview
                    </button>
                    <div style="display: flex; gap: 6px; width: 100%;">
                        <button class="btn btn-secondary btn-small" style="flex: 1;" onclick="revertBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">
                            ↩ Edit
                        </button>
                        <button class="btn btn-destructive btn-small" style="flex: 1;" onclick="cancelBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">
                             Cancel
                        </button>
                    </div>
                `;

                card.innerHTML = `
                    <div class="history-card-header" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; flex-wrap: wrap;">
                        <span style="${titleStyle}">Bill #${bill.bill_number || bill.id}</span>
                        <div style="display: flex; align-items: center; gap: 6px;">
                            ${badgeHtml}
                            <span style="${priceStyle}">₹${bill.final_amount.toFixed(2)}</span>
                        </div>
                    </div>
                    <div class="history-card-details">
                        ${bill.timestamp} | ${bill.payment_mode}
                    </div>
                    ${itemsHtml}
                    <div style="display: flex; gap: 6px; flex-direction: column; margin-top: 12px;">
                        ${actionButtonsHtml}
                    </div>
                `;
                container.appendChild(card);
            });
        }
    } catch (err) {
        console.error("Error fetching bill history", err);
        container.innerHTML = '<div style="color: red; text-align: center; font-size: 12px;">Failed to load history</div>';
    }
}

async function revertBillFromHistory(billId, displayNo) {
    const label = displayNo ? `#${displayNo}` : `#${billId}`;
    const _swalRes11160 = await Swal.fire({ text: `Are you sure you want to revert Bill ${label}? The stock will be restored and you can edit the items in the cart.`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
    if (!_swalRes11160.isConfirmed) return;

    try {
        const response = await fetch(`/api/bills/${billId}/revert`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            // Load items into active cart
            cart = data.items;
            const discountInput = document.getElementById('discount-input');
            if (discountInput) {
                discountInput.value = data.discount;
            }
            renderCart();

            // Refresh product catalog stock levels dynamically
            await refreshProductCatalog();

            // Refresh bill history list
            fetchBillHistory();
        } else {
            await Swal.fire(data.detail || "Failed to revert bill");
        }
    } catch (err) {
        await Swal.fire("Error connecting to server.");
        console.error(err);
    }
}

document.addEventListener('DOMContentLoaded', fetchBillHistory);

async function cancelBillFromHistory(billId, displayNo) {
    const label = displayNo ? `#${displayNo}` : `#${billId}`;
    const _swalRes12345 = await Swal.fire({ text: `Are you sure you want to CANCEL Bill ${label}? The stock will be restored, and the bill will be marked as cancelled.`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
    if (!_swalRes12345.isConfirmed) return;

    try {
        const response = await fetch(`/api/bills/${billId}/revert`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            await Swal.fire(`Bill ${label} has been cancelled and stock restored.`);

            // Refresh product catalog stock levels dynamically
            await refreshProductCatalog();

            // Refresh bill history list
            fetchBillHistory();
        } else {
            await Swal.fire(data.detail || "Failed to cancel bill");
        }
    } catch (err) {
        await Swal.fire("Error connecting to server.");
        console.error(err);
    }
}

// Dynamic Frontend Catalog Renderer
function renderProducts(productsList) {
    const grid = document.querySelector('.product-grid');
    if (!grid) return;

    grid.innerHTML = '';

    if (productsList.length === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: #718096;">
                No products found. Please ask the Manager to add some inventory.
            </div>
        `;
        return;
    }

    productsList.forEach(product => {
        const card = document.createElement('div');

        card.dataset.productId = product.id;
        card.dataset.productName = product.name;
        card.dataset.stock = product.stock;
        card.dataset.price = product.price;
        card.dataset.productType = product.product_type || 'solid';
        card.dataset.unit = product.unit || 'Pcs';
        card.dataset.image = product.image_filename || '';

        if (product.stock > 0) {
            card.className = 'product-card';
            card.style.cursor = 'pointer';
            card.onclick = () => handleProductCardClick(card);

            const imageHtml = product.image_filename
                ? `<img src="/photos/${encodeURIComponent(product.image_filename)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/static/images/no-image.png'" alt="${escapeHTML(product.name)}" class="product-image">`
                : `<div class="product-image" style="display: flex; align-items: center; justify-content: center; color: #A0AEC0; font-size: 12px;">No Image</div>`;

            const stockHtml = product.stock <= 5
                ? `<div class="product-stock-display" style="font-size: 10px; color: var(--destructive); margin-bottom: 4px; font-weight: bold;">Only ${product.stock} left!</div>`
                : `<div class="product-stock-display" style="font-size: 10px; color: #4A5568; margin-bottom: 4px;">Stock: ${product.stock}</div>`;

            card.innerHTML = `
                ${imageHtml}
                <div class="product-name">${escapeHTML(product.name)}</div>
                <div class="product-price">₹${product.price.toFixed(2)}</div>
                ${stockHtml}
                <button class="btn btn-small" style="margin-top: auto;">Add to Cart</button>
            `;
        } else {
            card.className = 'product-card out-of-stock-card';
            card.style.opacity = '0.65';
            card.style.cursor = 'not-allowed';
            card.style.position = 'relative';

            const imageHtml = product.image_filename
                ? `<img src="/photos/${encodeURIComponent(product.image_filename)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='/static/images/no-image.png'" alt="${escapeHTML(product.name)}" class="product-image" style="filter: grayscale(100%);">`
                : `<div class="product-image" style="display: flex; align-items: center; justify-content: center; color: #A0AEC0; font-size: 12px;">No Image</div>`;

            card.innerHTML = `
                <div style="position: absolute; top: 10px; left: 10px; background: #E53E3E; color: white; font-size: 10px; font-weight: bold; padding: 4px 8px; border-radius: 4px; z-index: 10;">OUT OF STOCK</div>
                ${imageHtml}
                <div class="product-name">${escapeHTML(product.name)}</div>
                <div class="product-price">₹${product.price.toFixed(2)}</div>
                <div class="product-stock-display" style="font-size: 10px; color: #E53E3E; margin-bottom: 4px; font-weight: bold;">Out of Stock</div>
                <button class="btn btn-secondary btn-small" style="margin-top: auto; cursor: not-allowed; width: 100%;" disabled>Out of Stock</button>
            `;
        }
        grid.appendChild(card);
    });
}

// Fetch real-time inventory from backend and refresh catalog view
async function refreshProductCatalog() {
    try {
        const shopkeeperId = typeof ACTIVE_SHOPKEEPER_ID !== 'undefined' ? ACTIVE_SHOPKEEPER_ID : '';
        if (!shopkeeperId) return;

        const response = await fetch(`/api/inventory/data/${shopkeeperId}`);
        const data = await response.json();

        if (response.ok) {
            renderProducts(data.products);
        } else {
            console.error("Failed to load inventory data", data.detail);
        }
    } catch (err) {
        console.error("Error refreshing product catalog", err);
    }
}

// ==========================================================================
// SPA Printer & Web Bluetooth Global Connection Manager
// ==========================================================================

// Global Printer Connection State
let bluetoothDevice = null;
let writeCharacteristic = null;
let activeBillData = null; // Stored locally to allow Bluetooth & Browser reprinting

// Default Calibration Settings
const DEFAULT_SETTINGS = {
    width: '58',
    fontSize: '10',
    lineHeight: '1.0',
    charLimit: '32',
    autoPrint: false
};

function getSettings() {
    const width = localStorage.getItem('pos_print_width') || DEFAULT_SETTINGS.width;
    const defaultCharLimit = width === '58' ? DEFAULT_SETTINGS.charLimit : '48';
    return {
        width: width,
        fontSize: localStorage.getItem('pos_print_fontSize') || DEFAULT_SETTINGS.fontSize,
        lineHeight: localStorage.getItem('pos_print_lineHeight') || DEFAULT_SETTINGS.lineHeight,
        charLimit: localStorage.getItem('pos_print_charLimit') || defaultCharLimit,
        autoPrint: localStorage.getItem('pos_print_autoPrint') === 'true'
    };
}

function saveSettings(settings) {
    localStorage.setItem('pos_print_width', settings.width);
    localStorage.setItem('pos_print_fontSize', settings.fontSize);
    localStorage.setItem('pos_print_lineHeight', settings.lineHeight);
    localStorage.setItem('pos_print_charLimit', settings.charLimit);
    localStorage.setItem('pos_print_autoPrint', settings.autoPrint);
}

function applySettings() {
    const settings = getSettings();
    const is58 = settings.width === '58';

    // Width toggles
    document.querySelectorAll('.width-toggle-buttons .toggle-btn').forEach(btn => {
        if (btn.dataset.width === settings.width) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    // Font size slider (if rendered)
    const fontSlider = document.getElementById('font-size-slider');
    if (fontSlider) {
        const fontVal = document.getElementById('font-size-val');
        fontSlider.value = settings.fontSize;
        fontVal.textContent = settings.fontSize + 'px';
    }

    // Line spacing slider (if rendered)
    const heightSlider = document.getElementById('line-height-slider');
    if (heightSlider) {
        const heightVal = document.getElementById('line-height-val');
        heightSlider.value = settings.lineHeight;
        heightVal.textContent = settings.lineHeight;
    }

    // Character width slider limits & value adjustment (if rendered)
    const charSlider = document.getElementById('char-limit-slider');
    if (charSlider) {
        const charVal = document.getElementById('char-limit-val');
        if (settings.width === '58') {
            charSlider.min = '24';
            charSlider.max = '34';
        } else {
            charSlider.min = '40';
            charSlider.max = '48';
        }
        charSlider.value = settings.charLimit;
        charVal.textContent = settings.charLimit + ' chars';
    }

    // Auto print switch (if rendered)
    const autoSwitch = document.getElementById('auto-print-switch');
    if (autoSwitch) {
        autoSwitch.checked = settings.autoPrint;
    }

    // Standard receipt layouts parameters
    const previewWidth = is58 ? '240px' : '380px';
    const printWidth = is58 ? '44mm' : '72mm';
    const printPadding = is58 ? '1mm' : '3mm';

    // Apply CSS custom variables dynamically to receipt containers
    const applyVars = (container) => {
        if (!container) return;
        container.style.setProperty('--receipt-preview-width', previewWidth);
        container.style.setProperty('--receipt-preview-font-size', settings.fontSize + 'px');
        container.style.setProperty('--receipt-preview-line-height', settings.lineHeight);
        container.style.setProperty('--print-width', printWidth);
        container.style.setProperty('--print-font-size', settings.fontSize + 'px');
        container.style.setProperty('--print-line-height', settings.lineHeight);
        container.style.setProperty('--print-padding', printPadding);
    };

    applyVars(document.getElementById('receipt-container-preview'));
    applyVars(document.getElementById('receipt-container'));
}

// Modal Control Functions
function openPrinterModal() {
    document.getElementById('printer-settings-modal').classList.add('active');
    applySettings();
}

function closePrinterModal() {
    document.getElementById('printer-settings-modal').classList.remove('active');
}

function openReceiptModal() {
    document.getElementById('receipt-preview-modal').classList.add('active');
    applySettings();
}

function closeReceiptModal() {
    document.getElementById('receipt-preview-modal').classList.remove('active');
    refreshProductCatalog();
}

// GATT Server Web Bluetooth Engine
async function connectToDevice(device) {
    const statusText = document.getElementById('bt-status-text');
    const headerStatus = document.getElementById('header-printer-status');
    const updateUi = (color, text) => {
        if (statusText) statusText.innerHTML = `<span style="color: ${color}; font-weight: bold;">${text}</span>`;
        if (headerStatus) {
            headerStatus.textContent = text.replace(/🟡 |🟢 | /g, '');
            headerStatus.parentElement.style.backgroundColor = color === '#48BB78' ? '#C6F6D5' : '#EDF2F7';
            headerStatus.parentElement.style.color = color === '#48BB78' ? '#22543D' : '#2D3748';
        }
    };

    updateUi('#D69E2E', `🟡 Connecting...`);
    bluetoothDevice = device;
    bluetoothDevice.addEventListener('gattserverdisconnected', onDisconnected);

    const server = await bluetoothDevice.gatt.connect();
    updateUi('#D69E2E', `🟡 Discovering...`);

    let service = null;
    const serviceUUIDs = [
        '0000ffe0-0000-1000-8000-00805f9b34fb', // Standard HM-10 Serial
        '000018f0-0000-1000-8000-00805f9b34fb', // Thermal Printer Service
        '49535343-fe7d-4ae5-8fa9-9fafd205e455'  // Microchip BLE
    ];

    for (const uuid of serviceUUIDs) {
        try {
            service = await server.getPrimaryService(uuid);
            if (service) break;
        } catch (e) {
            // console.log(`Service ${uuid} check skipped.`);
        }
    }

    if (!service) {
        try {
            const services = await server.getPrimaryServices();
            if (services.length > 0) service = services[0];
        } catch (e) {
            console.error(e);
        }
    }

    if (!service) throw new Error("No primary service discovered.");

    updateUi('#D69E2E', `🟡 Initializing...`);
    const characteristics = await service.getCharacteristics();
    for (const char of characteristics) {
        if (char.properties.write || char.properties.writeWithoutResponse) {
            writeCharacteristic = char;
            break;
        }
    }

    if (!writeCharacteristic) throw new Error("No write channel found.");

    updateUi('#48BB78', `🟢 Connected`);
    const testBtn = document.getElementById('bt-test-btn');
    if (testBtn) testBtn.style.display = 'block';
}

async function connectBluetooth() {
    const statusText = document.getElementById('bt-status-text');
    try {
        if (!navigator.bluetooth) {
            throw new Error("Web Bluetooth not supported by browser. Use Chrome/Edge.");
        }
        const device = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices: [
                '0000ffe0-0000-1000-8000-00805f9b34fb',
                '000018f0-0000-1000-8000-00805f9b34fb',
                '49535343-fe7d-4ae5-8fa9-9fafd205e455'
            ]
        });
        await connectToDevice(device);
    } catch (err) {
        console.error(err);
        if (statusText) statusText.innerHTML = `<span style="color: #E53E3E; font-weight: bold;"> Connect Failed</span>`;
        writeCharacteristic = null;
        bluetoothDevice = null;
    }
}

async function autoConnectBluetooth() {
    if (!navigator.bluetooth || !navigator.bluetooth.getDevices) return;
    try {
        const devices = await navigator.bluetooth.getDevices();
        if (devices.length > 0) {
            await connectToDevice(devices[0]);
        }
    } catch (err) {
        console.error("Auto-connect failed", err);
    }
}

function onDisconnected() {
    const statusText = document.getElementById('bt-status-text');
    const headerStatus = document.getElementById('header-printer-status');
    if (statusText) statusText.innerHTML = '<span style="color: #718096; font-weight: bold;"> Disconnected</span>';
    if (headerStatus) {
        headerStatus.textContent = 'Disconnected';
        headerStatus.parentElement.style.backgroundColor = '#EDF2F7';
        headerStatus.parentElement.style.color = '#2D3748';
    }
    writeCharacteristic = null;
    bluetoothDevice = null;
    const testBtn = document.getElementById('bt-test-btn');
    if (testBtn) testBtn.style.display = 'none';

    // Auto reconnect loop (every 2 seconds) for seamless connection retention
    setTimeout(autoConnectBluetooth, 2000);
}

async function sendPrintData(bytes) {
    const statusText = document.getElementById('bt-status-text');
    if (!writeCharacteristic) {
        await Swal.fire("Printer is not connected. Connect via Bluetooth first!");
        openPrinterModal();
        return;
    }

    const CHUNK_SIZE = 20; // BLE standard MTU chunk boundaries
    try {
        for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
            const chunk = bytes.slice(i, i + CHUNK_SIZE);
            await writeCharacteristic.writeValue(chunk);
            await new Promise(resolve => setTimeout(resolve, 35)); // congestion prevention delay
        }
    } catch (err) {
        console.error("Direct printing failed", err);
        if (statusText) statusText.innerHTML = `<span style="color: #E53E3E; font-weight: bold;"> Print Failed</span>`;
    }
}

// Lightweight ESC/POS Command Packetizer (Cleaned Binary Compiler)
class EscPosEncoder {
    constructor(charLimit = 28) {
        this.charLimit = charLimit;
        this.buffer = [];
    }
    addRaw(bytes) {
        this.buffer = this.buffer.concat(bytes);
        return this;
    }
    init() {
        this.addRaw([0x1B, 0x40]);
        return this;
    }
    align(type) {
        const alignMap = { left: 0x00, center: 0x01, right: 0x02 };
        this.addRaw([0x1B, 0x61, alignMap[type] || 0x00]);
        return this;
    }
    bold(enable) {
        this.addRaw([0x1B, 0x45, enable ? 0x01 : 0x00]);
        return this;
    }
    fontSize(size) {
        if (size === 'double') {
            this.addRaw([0x1D, 0x21, 0x11]);
        } else {
            this.addRaw([0x1D, 0x21, 0x00]);
        }
        return this;
    }
    text(str) {
        let cleanStr = str.replace(/₹/g, 'Rs.');
        const encoder = new TextEncoder();
        const encoded = encoder.encode(cleanStr);
        this.buffer = this.buffer.concat(Array.from(encoded));
        return this;
    }
    line(str = '') {
        this.text(str + '\n');
        return this;
    }
    header(str) {
        this.align('center').fontSize('double').bold(true).line(str).fontSize('normal').bold(false).align('left');
        return this;
    }
    divider() {
        this.line('-'.repeat(this.charLimit));
        return this;
    }
    row(left, right) {
        const spaceCount = this.charLimit - (left.length + right.length);
        if (spaceCount > 0) {
            this.line(left + ' '.repeat(spaceCount) + right);
        } else if (spaceCount === 0) {
            this.line(left + right);
        } else {
            const maxLeftLen = this.charLimit - right.length - 1;
            const truncatedLeft = left.substring(0, maxLeftLen);
            const extraSpaces = this.charLimit - (truncatedLeft.length + right.length);
            this.line(truncatedLeft + ' '.repeat(extraSpaces) + right);
        }
        return this;
    }
    itemRow(itemName, qty, total) {
        const qtyStr = String(qty);
        const totalStr = String(total);
        const itemColWidth = this.charLimit - 12;
        const qtyColWidth = 4;
        const totalColWidth = 8;

        let words = itemName.split(' ');
        let lines = [];
        let currentLine = '';

        for (let word of words) {
            if (word.length > itemColWidth) {
                if (currentLine.length > 0) {
                    lines.push(currentLine);
                    currentLine = '';
                }
                while (word.length > itemColWidth) {
                    lines.push(word.substring(0, itemColWidth));
                    word = word.substring(itemColWidth);
                }
                currentLine = word;
            } else if (currentLine.length + word.length + (currentLine.length > 0 ? 1 : 0) <= itemColWidth) {
                currentLine += (currentLine.length > 0 ? ' ' : '') + word;
            } else {
                lines.push(currentLine);
                currentLine = word;
            }
        }
        if (currentLine.length > 0) {
            lines.push(currentLine);
        }
        if (lines.length === 0) lines.push(" ");

        for (let i = 0; i < lines.length; i++) {
            const leftPadded = lines[i].padEnd(itemColWidth, ' ');
            if (i === 0) {
                const centerPadded = qtyStr.padStart(qtyColWidth, ' ');
                const rightPadded = totalStr.padStart(totalColWidth, ' ');
                this.line(leftPadded + centerPadded + rightPadded);
            } else {
                this.line(leftPadded);
            }
        }
        return this;
    }
    feed(lines = 3) {
        this.addRaw(new Array(lines).fill(0x0A));
        return this;
    }
    getBytes() {
        return new Uint8Array(this.buffer);
    }
}

// Compile Receipt directly from JSON structure (not Dom Parsing)
function compileReceiptBytes(billData) {
    const settings = getSettings();
    const charLimit = parseInt(settings.charLimit);
    const encoder = new EscPosEncoder(charLimit);

    encoder.init();

    // If cancelled, print void alert at very top
    if (billData.is_cancelled) {
        encoder.align('center').bold(true).line("*** VOID / CANCELLED ***").line("*** NOT VALID RECEIPT ***").divider();
    }

    // Store header names
    encoder.header("Ponnangai");
    encoder.header("Enterprises");

    // Subheaders
    encoder.align('center').line("Housekeeping Products");
    encoder.align('center').line("Thank you for shopping!");

    // Metas
    const billNo = `Bill #: ${billData.bill_number || billData.id}`;
    const timestampStr = billData.timestamp;
    encoder.align('left').row(billNo, timestampStr);

    const cashier = billData.cashier_name || 'Unknown';
    const payMode = billData.payment_mode || 'Cash';
    encoder.align('left').line(`Cashier: ${cashier} | Mode: ${payMode}`);

    encoder.divider();
    encoder.align('left').itemRow("Item", "Qty", "Total");
    encoder.divider();

    // Products list
    billData.items.forEach(item => {
        encoder.itemRow(item.name, item.quantity, item.total.toFixed(2));
    });

    encoder.divider();

    // Summary totals
    encoder.row("Subtotal:", billData.total_amount.toFixed(2));
    if (billData.discount > 0) {
        encoder.row("Discount:", `- ${billData.discount.toFixed(2)}`);
    }

    if (billData.is_cancelled) {
        encoder.bold(true).row("VOID TOTAL:", `Rs.${billData.final_amount.toFixed(2)}`).bold(false);
    } else {
        encoder.bold(true).row("FINAL TOTAL:", `Rs.${billData.final_amount.toFixed(2)}`).bold(false);
    }

    // Footer greetings
    encoder.feed(1).align('center').line("Please visit again!");
    encoder.feed(5);
    encoder.addRaw([0x1D, 0x56, 0x42, 0x00]); // Tear serration feed cut

    return encoder.getBytes();
}

// Generate receipt preview mockup HTML on screen
function generateReceiptHtml(billData) {
    let itemsHtml = '';
    billData.items.forEach(item => {
        itemsHtml += `
            <div class="receipt-item" style="${billData.is_cancelled ? 'text-decoration: line-through; opacity: 0.7;' : ''}">
                <div style="flex: 2; word-break: break-word;">${escapeHTML(item.name)}</div>
                <div style="flex: 1; text-align: center;">${item.quantity}</div>
                <div style="flex: 1; text-align: right;">${item.total.toFixed(2)}</div>
            </div>
        `;
    });

    const discountHtml = billData.discount > 0 ? `
        <div style="display: flex; justify-content: space-between; font-size: 9px; color: #4A5568; ${billData.is_cancelled ? 'text-decoration: line-through;' : ''}">
            <span>Discount:</span>
            <span>- ${billData.discount.toFixed(2)}</span>
        </div>
    ` : '';

    const cancelledHeaderHtml = billData.is_cancelled ? `
        <div style="background-color: #FFF5F5; color: #E53E3E; border: 2px dashed #E53E3E; padding: 8px 4px; border-radius: 4px; font-weight: 800; font-size: 11px; text-align: center; margin-bottom: 12px; letter-spacing: 0.5px;">
             VOID / CANCELLED RECEIPT 
        </div>
    ` : '';

    return `
        ${cancelledHeaderHtml}
        <div class="receipt-header" style="${billData.is_cancelled ? 'opacity: 0.7;' : ''}">
            <h2 style="font-size: 15px; margin-bottom: 4px; font-weight: 700; line-height: 1.2;">Ponnangai<br>Enterprises</h2>
            <div style="font-size: 11px; margin-bottom: 2px;">Housekeeping Products</div>
            <div style="font-size: 9px; margin-bottom: 4px;">Thank you for shopping!</div>
            
            <div class="receipt-bill-meta" style="display: flex; justify-content: space-between; font-size: 9px; margin-top: 8px;">
                <span>Bill #: ${billData.bill_number || billData.id}</span>
                <span>${billData.timestamp}</span>
            </div>
            <div class="receipt-cashier-meta" style="text-align: left; font-size: 9px; margin-top: 2px;">
                Cashier: ${billData.cashier_name || 'Unknown'} | Mode: ${billData.payment_mode}
            </div>
        </div>

        <div style="margin-top: 8px; border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 4px; font-weight: bold; font-size: 9px; display: flex; ${billData.is_cancelled ? 'opacity: 0.7;' : ''}">
            <div style="flex: 2;">Item</div>
            <div style="flex: 1; text-align: center;">Qty</div>
            <div style="flex: 1; text-align: right;">Total</div>
        </div>

        ${itemsHtml}

        <div class="receipt-summary" style="margin-top: 8px;">
            <div style="display: flex; justify-content: space-between; font-size: 9px; ${billData.is_cancelled ? 'text-decoration: line-through; opacity: 0.7;' : ''}">
                <span>Subtotal:</span>
                <span>${billData.total_amount.toFixed(2)}</span>
            </div>
            ${discountHtml}
            
            <div class="receipt-total" style="${billData.is_cancelled ? 'text-decoration: line-through; color: #E53E3E;' : ''}">
                <span>FINAL TOTAL:</span>
                <span>₹${billData.final_amount.toFixed(2)}</span>
            </div>
        </div>
        
        <div class="receipt-footer" style="text-align: center; font-size: 9px; margin-top: 16px; font-style: italic;">
            Please visit again!
        </div>
    `;
}

// Dynamic Print flow triggers from checkout success or history logs
async function handlePrintFlow(billId, preloadedBill = null) {
    try {
        let bill = preloadedBill;
        if (!bill) {
            const response = await fetch(`/api/bills/${billId}`);
            const data = await response.json();
            if (response.ok) {
                bill = data.bill;
            } else {
                await Swal.fire("Could not load receipt details.");
                return;
            }
        }

        activeBillData = bill;

        // Generate HTML for receipt structures
        const receiptHtml = generateReceiptHtml(activeBillData);
        const previewEl = document.getElementById('receipt-container-preview');
        if (previewEl) previewEl.innerHTML = receiptHtml;

        const printBox = document.getElementById('receipt-container');
        if (printBox) {
            printBox.innerHTML = receiptHtml;
        }

        // Close recent bills modal if it's open
        if (typeof closeRecentBillsModal === 'function') {
            closeRecentBillsModal();
        }

        // Pop open the Receipt Preview modal
        openReceiptModal();

        // Check Bluetooth Autoprint triggers
        const settings = getSettings();
        if (settings.autoPrint) {
            if (writeCharacteristic) {
                await printActiveBillBluetooth();
            }
        }
    } catch (err) {
        console.error(err);
        await Swal.fire("Server communication failure.");
    }
}

async function printActiveBillBluetooth() {
    if (!activeBillData) return;
    const bytes = compileReceiptBytes(activeBillData);
    await sendPrintData(bytes);
}

function printActiveBillBrowser() {
    window.print();
}

async function printTestReceipt() {
    const settings = getSettings();
    const charLimit = parseInt(settings.charLimit);
    const encoder = new EscPosEncoder(charLimit);

    encoder.init();
    encoder.align('center').bold(true).fontSize('double').line("Niyama POS").fontSize('normal').bold(false);
    encoder.divider();
    encoder.bold(true).line("Bluetooth Pairing Success!").bold(false);
    encoder.line("Your thermal printer is");
    encoder.line("fully connected & ready.");
    encoder.divider();
    encoder.feed(5);
    encoder.addRaw([0x1D, 0x56, 0x42, 0x00]);

    const bytes = encoder.getBytes();
    await sendPrintData(bytes);
}

// In-Page Configuration Init
document.addEventListener('DOMContentLoaded', () => {
    // Force user's ideal calibration settings on first load
    if (!localStorage.getItem('pos_print_calibrated_ideal_v4')) {
        localStorage.setItem('pos_print_width', '58');
        localStorage.setItem('pos_print_fontSize', '10');
        localStorage.setItem('pos_print_lineHeight', '1.0');
        localStorage.setItem('pos_print_charLimit', '32');
        localStorage.setItem('pos_print_autoPrint', 'false');
        localStorage.setItem('pos_print_calibrated_ideal_v4', 'true');
    }

    applySettings();

    // Background Auto Connect to paired printer on page load
    autoConnectBluetooth();

    // Setup controls events (if rendered for Admin/Manager roles)
    document.querySelectorAll('.width-toggle-buttons .toggle-btn').forEach(btn => {
        btn.onclick = function (e) {
            const width = e.target.dataset.width;
            const settings = getSettings();
            settings.width = width;
            settings.charLimit = width === '58' ? '32' : '48';
            saveSettings(settings);
            applySettings();
        };
    });

    const fontSlider = document.getElementById('font-size-slider');
    if (fontSlider) {
        fontSlider.oninput = function (e) {
            const settings = getSettings();
            settings.fontSize = e.target.value;
            saveSettings(settings);
            applySettings();
        };
    }

    const heightSlider = document.getElementById('line-height-slider');
    if (heightSlider) {
        heightSlider.oninput = function (e) {
            const settings = getSettings();
            settings.lineHeight = e.target.value;
            saveSettings(settings);
            applySettings();
        };
    }

    const charSlider = document.getElementById('char-limit-slider');
    if (charSlider) {
        charSlider.oninput = function (e) {
            const settings = getSettings();
            settings.charLimit = e.target.value;
            saveSettings(settings);
            applySettings();
        };
    }

    const autoSwitch = document.getElementById('auto-print-switch');
    if (autoSwitch) {
        autoSwitch.onchange = function (e) {
            const settings = getSettings();
            settings.autoPrint = e.target.checked;
            saveSettings(settings);
            applySettings();
        };
    }
});

// ==========================================================================
// Cash Tracker Logic
// ==========================================================================

function switchTab(tabId) {
    if (tabId === 'pos') {
        document.getElementById('pos-view').style.display = ''; // falls back to .shop-layout flex
        document.getElementById('cash-view').style.display = 'none';

        document.getElementById('tab-pos').style.backgroundColor = 'var(--primary)';
        document.getElementById('tab-pos').style.color = 'white';
        document.getElementById('tab-cash').style.backgroundColor = '#EDF2F7';
        document.getElementById('tab-cash').style.color = '#2D3748';
    } else {
        document.getElementById('pos-view').style.display = 'none';
        document.getElementById('cash-view').style.display = 'grid'; // using grid layout

        document.getElementById('tab-pos').style.backgroundColor = '#EDF2F7';
        document.getElementById('tab-pos').style.color = '#2D3748';
        document.getElementById('tab-cash').style.backgroundColor = 'var(--primary)';
        document.getElementById('tab-cash').style.color = 'white';

        fetchCashData();
    }
}

async function fetchCashData() {
    const shopkeeperId = typeof ACTIVE_SHOPKEEPER_ID !== 'undefined' ? ACTIVE_SHOPKEEPER_ID : '';
    try {
        const response = await fetch(`/api/cash-transactions?shopkeeper_id=${shopkeeperId}`);
        const data = await response.json();

        if (response.ok) {
            if (document.getElementById('cash-balance')) document.getElementById('cash-balance').textContent = `₹${data.balance.toFixed(2)}`;
            if (document.getElementById('cash-opening')) document.getElementById('cash-opening').textContent = `₹${(data.opening_balance || 0).toFixed(2)}`;
            if (document.getElementById('cash-sales')) document.getElementById('cash-sales').textContent = `₹${data.cash_sales.toFixed(2)}`;
            if (document.getElementById('cash-upi-sales')) document.getElementById('cash-upi-sales').textContent = `₹${(data.upi_sales || 0).toFixed(2)}`;
            if (document.getElementById('cash-out')) document.getElementById('cash-out').textContent = `-₹${data.total_out.toFixed(2)}`;
            if (document.getElementById('cash-collection')) document.getElementById('cash-collection').textContent = `-₹${(data.total_collection || 0).toFixed(2)}`;
            if (document.getElementById('cash-in')) document.getElementById('cash-in').textContent = `+₹${data.total_in.toFixed(2)}`;

            const container = document.getElementById('cash-history-container');
            container.innerHTML = '';

            if (data.transactions.length === 0) {
                container.innerHTML = '<div style="text-align: center; color: #A0AEC0; margin-top: 20px; font-size: 14px;">No cash transactions today</div>';
                return;
            }

            data.transactions.forEach(t => {
                let typeLabel = 'Money IN';
                let color = '#319795';
                let sign = '+';
                if (t.type === 'OUT' || t.type === 'EXPENSE') {
                    typeLabel = 'Expense';
                    color = '#E53E3E';
                    sign = '-';
                } else if (t.type === 'COLLECTION') {
                    typeLabel = 'Handover to Owner';
                    color = '#DD6B20';
                    sign = '-';
                } else if (t.type === 'OPENING') {
                    typeLabel = 'Opening Balance';
                    color = '#4A5568';
                    sign = '+';
                }

                // Parse timestamp with IST offset if missing timezone indicator
                let txIso = t.timestamp || '';
                if (txIso && !txIso.includes('Z') && !txIso.includes('+')) {
                    txIso = txIso + '+05:30';
                }
                const txTime = new Date(txIso);
                const now = new Date();
                const diffSecs = (now - txTime) / 1000;
                
                // Prioritize server-calculated can_revert; fallback to 3-minute (180s) window
                const canRevert = (t.can_revert !== undefined) ? t.can_revert : (diffSecs >= -30 && diffSecs < 180);

                const timeStr = t.formatted_time || (txIso ? txTime.toLocaleString('en-IN', {
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', hour12: true,
                    timeZone: 'Asia/Kolkata'
                }) : '');

                const card = document.createElement('div');
                card.style.padding = '12px';
                card.style.borderBottom = '1px solid #E2E8F0';
                card.style.display = 'flex';
                card.style.justifyContent = 'space-between';
                card.style.alignItems = 'center';

                let revertBtnHtml = '';
                if (canRevert) {
                    revertBtnHtml = `<button onclick="revertCashTransaction(${t.id})" style="margin-left: 12px; background: #FFF5F5; border: 1px solid #FEB2B2; color: #E53E3E; cursor: pointer; font-size: 11px; font-weight: 600; padding: 4px 8px; border-radius: 4px; transition: all 0.2s;">Revert</button>`;
                }

                card.innerHTML = `
                    <div>
                        <div style="font-weight: 600; font-size: 14px; color: ${color};">${typeLabel}</div>
                        <div style="font-size: 12px; color: #718096;">${escapeHTML(t.description || 'No description')}</div>
                        <div style="font-size: 10px; color: #A0AEC0; margin-top: 4px;">${timeStr}</div>
                    </div>
                    <div style="display: flex; align-items: center;">
                        <div style="font-weight: bold; font-size: 16px; color: ${color};">
                            ${sign}₹${t.amount.toFixed(2)}
                        </div>
                        ${revertBtnHtml}
                    </div>
                `;
                container.appendChild(card);
            });
        }
    } catch (err) {
        console.error("Error fetching cash data", err);
    }
}

async function submitCashTransaction() {
    const amount = parseFloat(document.getElementById('cash-amount').value);
    const type = document.getElementById('cash-type').value;
    const desc = document.getElementById('cash-desc').value;
    const shopkeeperId = typeof ACTIVE_SHOPKEEPER_ID !== 'undefined' ? ACTIVE_SHOPKEEPER_ID : '';

    if (isNaN(amount) || amount <= 0) {
        await Swal.fire("Please enter a valid amount greater than 0");
        return;
    }

    const payload = {
        amount: amount,
        type: type,
        description: desc,
        shopkeeper_id: shopkeeperId
    };

    try {
        const response = await fetch('/api/cash-transactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (response.ok) {
            document.getElementById('cash-amount').value = '';
            document.getElementById('cash-desc').value = '';
            fetchCashData();
        } else {
            await Swal.fire("Failed to record cash transaction: " + (data.detail || 'Unknown error'));
        }
    } catch (err) {
        console.error("Error submitting cash transaction", err);
        await Swal.fire("Network error while submitting cash transaction.");
    }
}

async function promptOpeningBalance() {
    const { value: amount } = await Swal.fire({
        title: 'Enter Opening Balance',
        input: 'number',
        inputLabel: 'Amount (₹)',
        inputPlaceholder: 'Enter opening amount in drawer',
        showCancelButton: true,
        inputValidator: (value) => {
            if (!value || value <= 0) {
                return 'You need to write a positive amount!'
            }
        }
    });

    if (amount) {
        const shopkeeperId = typeof ACTIVE_SHOPKEEPER_ID !== 'undefined' ? ACTIVE_SHOPKEEPER_ID : '';
        const payload = {
            amount: parseFloat(amount),
            type: 'OPENING',
            description: 'Opening Balance',
            shopkeeper_id: shopkeeperId
        };

        try {
            const response = await fetch('/api/cash-transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (response.ok) {
                await Swal.fire('Saved!', 'Opening balance has been added.', 'success');
                if (typeof fetchCashData === 'function') {
                    fetchCashData();
                }
            } else {
                const data = await response.json();
                await Swal.fire('Error', data.detail || 'Failed to save', 'error');
            }
        } catch (err) {
            console.error("Error saving opening balance", err);
            await Swal.fire('Error', 'Network error', 'error');
        }
    }
}

async function revertCashTransaction(txId) {
    const _swalRes47195 = await Swal.fire({ 
        title: "Revert Transaction?",
        text: "Are you sure you want to revert this cash transaction?", 
        icon: 'warning', 
        showCancelButton: true, 
        confirmButtonColor: 'var(--primary)', 
        cancelButtonColor: '#C53030',
        confirmButtonText: "Yes, revert"
    });
    if (!_swalRes47195.isConfirmed) return;
    try {
        let response = await fetch(`/api/cash-transactions/${txId}/revert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        if (response.status === 404 || response.status === 405) {
            response = await fetch(`/api/cash-transactions/${txId}`, {
                method: 'DELETE'
            });
        }
        const data = await response.json();
        if (response.ok && (data.status === 'success' || !data.detail)) {
            await Swal.fire({
                title: "Reverted!",
                text: "Transaction has been reverted successfully.",
                icon: "success",
                timer: 1500,
                showConfirmButton: false
            });
            fetchCashData();
        } else {
            await Swal.fire("Failed to revert: " + (data.detail || 'Unknown error'));
        }
    } catch (err) {
        console.error("Error reverting", err);
        await Swal.fire("Network error while reverting.");
    }
}

function toggleMobileMenu() {
    const controls = document.querySelector(".header-controls");
    const overlay = document.getElementById("mobile-menu-overlay");
    if (controls) controls.classList.toggle("active");
    if (overlay) overlay.classList.toggle("active");
}

// Close modals when clicking outside or pressing ESC
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
        const activeModals = document.querySelectorAll('.modal-overlay');
        activeModals.forEach(m => {
            // Some modals use 'display: flex', others use '.active' class
            if (m.style.display === 'flex' || m.classList.contains('active')) {
                if (m.id === 'printer-settings-modal' && typeof closePrinterModal === 'function') closePrinterModal();
                else if (m.id === 'receipt-preview-modal' && typeof closeReceiptModal === 'function') closeReceiptModal();
                else if (m.id === 'shop-selector-modal') m.classList.remove('active');
                else m.style.display = 'none';
                m.classList.remove('active');
            }
        });
    }
});

document.addEventListener('click', function (e) {
    if (e.target.classList.contains('modal-overlay')) {
        const m = e.target;
        if (m.id === 'printer-settings-modal' && typeof closePrinterModal === 'function') closePrinterModal();
        else if (m.id === 'receipt-preview-modal' && typeof closeReceiptModal === 'function') closeReceiptModal();
        else if (m.id === 'shop-selector-modal') m.classList.remove('active');
        else m.style.display = 'none';
        m.classList.remove('active');
    }
});

// Global Modal Close Listeners for Esc and Backdrop Click
document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
        const activeModals = document.querySelectorAll('.modal-overlay');
        activeModals.forEach(m => {
            if (m.style.display === 'flex' || m.classList.contains('active')) {
                m.style.display = 'none';
                m.classList.remove('active');
            }
        });

        const shopSelector = document.getElementById('shop-selector-modal');
        if (shopSelector && shopSelector.classList.contains('active')) {
            shopSelector.classList.remove('active');
        }
    }
});

document.addEventListener('click', function (e) {
    if (e.target.classList.contains('modal-overlay')) {
        e.target.style.display = 'none';
        e.target.classList.remove('active');
    }
});
// === Modals Logic (Recent Bills & Product Add) ===

function openRecentBillsModal() {
    const modal = document.getElementById('recent-bills-modal');
    if (modal) {
        modal.classList.add('active');
        fetchBillHistory(); // Fetch and populate history
    }
}

function closeRecentBillsModal() {
    const modal = document.getElementById('recent-bills-modal');
    if (modal) {
        modal.classList.remove('active');
    }
}

let pendingProductData = null;
let isConfirmingAdd = false;

function handleProductCardClick(el) {
    if (!el) return;
    const d = el.dataset;
    openProductPopup(
        Number(d.productId),
        d.productName,
        parseFloat(d.price) || 0,
        parseFloat(d.stock) || 0,
        d.productType || 'solid',
        d.unit || 'Pcs',
        d.image || ''
    );
}

function openProductPopup(id, name, price, maxStock, productType, unit, imagePath) {
    pendingProductData = { id, name, price, maxStock, productType, unit };

    document.getElementById('popup-product-name').textContent = name;
    document.getElementById('popup-product-price').textContent = `₹${price.toFixed(2)}`;
    document.getElementById('popup-qty').value = 1;
    document.getElementById('popup-qty').max = maxStock;

    const imgEl = document.getElementById('popup-product-image');
    if (imgEl) {
        if (imagePath && imagePath.trim() !== '') {
            const imgBase = (window.STORAGE_URL && window.STORAGE_URL.trim() !== '') ? window.STORAGE_URL : '/photos';
            imgEl.src = imgBase + "/" + encodeURIComponent(imagePath);
            imgEl.style.display = 'block';
        } else {
            imgEl.style.display = 'none';
        }
    }

    const modal = document.getElementById('product-add-modal');
    if (modal) {
        modal.classList.add('active');
    }
}

function closeProductPopup() {
    const modal = document.getElementById('product-add-modal');
    if (modal) {
        modal.classList.remove('active');
    }
    pendingProductData = null;
}

function adjustPopupQty(amount) {
    const qtyInput = document.getElementById('popup-qty');
    if (!qtyInput) return;

    let currentQty = parseFloat(qtyInput.value) || 0;
    let newQty = currentQty + amount;

    // Ensure we don't go below 1 (or 0.01 depending on step, but 1 is safe for +/-, users can type decimals if needed)
    if (newQty < 1) newQty = 1;

    if (pendingProductData && pendingProductData.maxStock) {
        if (newQty > pendingProductData.maxStock) {
            newQty = pendingProductData.maxStock;
        }
    }

    qtyInput.value = newQty;
}

function confirmAddToCart() {
    if (isConfirmingAdd || !pendingProductData) return;

    let qty = parseFloat(document.getElementById('popup-qty').value);
    if (isNaN(qty) || qty <= 0) {
        Swal.fire({
            icon: 'error',
            title: 'Invalid Quantity',
            text: 'Please enter a valid quantity.'
        });
        return;
    }

    const { id, name, price, maxStock, productType, unit } = pendingProductData;
    const existingItem = cart.find(i => i.id === id);
    let newQty = existingItem ? existingItem.qty + qty : qty;

    if (newQty > maxStock) {
        Swal.fire({
            icon: 'error',
            title: 'Out of Stock',
            text: `Cannot add more. Only ${maxStock} available.`
        });
        return;
    }

    isConfirmingAdd = true;
    const addBtn = document.getElementById('popup-add-btn');
    if (addBtn) addBtn.disabled = true;

    try {
        if (existingItem) {
            existingItem.qty = newQty;
        } else {
            cart.push({ id, name, price, qty, maxStock, productType, unit });
        }
        renderCart();
        closeProductPopup();
    } finally {
        isConfirmingAdd = false;
        if (addBtn) addBtn.disabled = false;
    }
}

// === POS Product Search ===
function filterPosProducts() {
    const input = document.getElementById('pos-product-search');
    const clearBtn = document.getElementById('pos-search-clear-btn');
    const noResultsEl = document.getElementById('pos-no-search-results');
    if (!input) return;

    const rawQuery = input.value.trim();
    const terms = rawQuery.toLowerCase().split(/\s+/).filter(Boolean);

    if (clearBtn) {
        clearBtn.style.display = rawQuery.length > 0 ? 'flex' : 'none';
    }

    const cards = document.querySelectorAll('#pos-view .product-grid .product-card');
    let visibleCount = 0;

    cards.forEach(card => {
        const nameEl = card.querySelector('.product-name');
        const haystack = (
            card.dataset.productName ||
            card.dataset.name ||
            (nameEl ? nameEl.textContent : '')
        ).toLowerCase();

        const matches = terms.length === 0 || terms.every(term => haystack.includes(term));
        card.style.display = matches ? '' : 'none';
        if (matches) visibleCount++;
    });

    if (noResultsEl) {
        if (cards.length > 0 && visibleCount === 0 && terms.length > 0) {
            noResultsEl.textContent = `No products match "${rawQuery}".`;
            noResultsEl.style.display = 'block';
        } else {
            noResultsEl.style.display = 'none';
        }
    }
}

function clearPosSearch() {
    const input = document.getElementById('pos-product-search');
    if (!input) return;
    input.value = '';
    filterPosProducts();
    input.focus();
}

document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
        const input = document.getElementById('pos-product-search');
        if (input && document.activeElement === input && input.value.length > 0) {
            clearPosSearch();
        }
    }
});
