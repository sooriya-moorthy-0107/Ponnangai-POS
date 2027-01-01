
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


const ACTIVE_SHOPKEEPER_ID = ACTIVE_CASHIER_ID;
let cart = [];
let bluetoothDevice = null;
let printCharacteristic = null;
let activeBillData = null;

// Cash Tracker Logic for Factory
function switchTab(tabId) {
    if (tabId === 'pos') {
        document.getElementById('pos-view').style.display = '';
        document.getElementById('cash-view').style.display = 'none';

        document.getElementById('tab-pos').style.backgroundColor = 'var(--primary)';
        document.getElementById('tab-pos').style.color = 'white';
        document.getElementById('tab-cash').style.backgroundColor = '#EDF2F7';
        document.getElementById('tab-cash').style.color = '#2D3748';
    } else {
        document.getElementById('pos-view').style.display = 'none';
        document.getElementById('cash-view').style.display = 'grid';

        document.getElementById('tab-pos').style.backgroundColor = '#EDF2F7';
        document.getElementById('tab-pos').style.color = '#2D3748';
        document.getElementById('tab-cash').style.backgroundColor = 'var(--primary)';
        document.getElementById('tab-cash').style.color = 'white';

        fetchCashData();
    }
}

async function fetchCashData() {
    try {
        const response = await fetch(`/api/cash-transactions?shopkeeper_id=${ACTIVE_SHOPKEEPER_ID}`);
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

    if (isNaN(amount) || amount <= 0) {
        await Swal.fire("Please enter a valid amount greater than 0");
        return;
    }

    const payload = {
        amount: amount,
        type: type,
        description: desc,
        shopkeeper_id: ACTIVE_SHOPKEEPER_ID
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
        const payload = {
            amount: parseFloat(amount),
            type: 'OPENING',
            description: 'Opening Balance',
            shopkeeper_id: ACTIVE_SHOPKEEPER_ID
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
    const _swalRes6861 = await Swal.fire({ 
        title: "Revert Transaction?",
        text: "Are you sure you want to revert this cash transaction?", 
        icon: 'warning', 
        showCancelButton: true, 
        confirmButtonColor: 'var(--primary)', 
        cancelButtonColor: '#C53030',
        confirmButtonText: "Yes, revert"
    });
    if (!_swalRes6861.isConfirmed) return;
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

function addSolid(id, name, price, unit) {
    const existing = cart.find(i => i.id === id);
    if (existing) {
        existing.qty += 1;
    } else {
        cart.push({ uid: Date.now().toString() + Math.random().toString().slice(2, 6), id, name, price, qty: 1, unit, type: 'solid' });
    }
    renderCart();
}

function addLiquid(id, name, price, rate_qty) {
    const existing1ltr = cart.find(i => i.id === id && i.packaging_type === '1ltr');
    const existing5ltr = cart.find(i => i.id === id && i.packaging_type === '5ltr');
    const existingLoose = cart.find(i => i.id === id && i.packaging_type === 'loose');
    const existingHalf = cart.find(i => i.id === id && i.packaging_type === '1/2 ltr');

    const base_rate = (rate_qty && rate_qty > 0 && price > 0) ? (price / rate_qty) : 0;
    
    const price1ltr = base_rate ? base_rate * 1 : 60;
    const price5ltr = base_rate ? base_rate * 5 : 250;
    const priceLoose = base_rate ? base_rate * 1 : 50;
    const priceHalf = base_rate ? base_rate * 0.5 : 40;

    if (!existing1ltr) {
        cart.push({ uid: Date.now().toString() + Math.random().toString().slice(2, 6), id, name, price: price1ltr, qty: 1, unit: 'Ltrs', type: 'liquid', packaging_type: '1ltr', bottle_type: 'Water Bottle', bottle_count: 1, base_rate: base_rate });
    } else if (!existing5ltr) {
        cart.push({ uid: Date.now().toString() + Math.random().toString().slice(2, 6), id, name, price: price5ltr, qty: 1, unit: 'Ltrs', type: 'liquid', packaging_type: '5ltr', bottle_type: '5Ltr Can', bottle_count: 1, base_rate: base_rate });
    } else if (!existingLoose) {
        cart.push({ uid: Date.now().toString() + Math.random().toString().slice(2, 6), id, name, price: priceLoose, qty: 1, unit: 'Ltrs', type: 'liquid', packaging_type: 'loose', bottle_type: '', bottle_count: 0, base_rate: base_rate });
    } else if (!existingHalf) {
        cart.push({ uid: Date.now().toString() + Math.random().toString().slice(2, 6), id, name, price: priceHalf, qty: 1, unit: 'Ltrs', type: 'liquid', packaging_type: '1/2 ltr', bottle_type: 'half Liter bottle', bottle_count: 1, base_rate: base_rate });
    } else {
        existing1ltr.qty += 1;
        existing1ltr.bottle_count = Math.floor(existing1ltr.qty);
    }
    renderCart();
}

function removeFromCart(uid) {
    cart = cart.filter(i => i.uid !== uid);
    renderCart();
}

function updateRate(uid, newRate) {
    const item = cart.find(i => i.uid === uid);
    if (!item) return;
    const val = parseFloat(newRate);
    if (isNaN(val) || val < 0) return;
    item.price = val;
    calculateTotal();
    renderCart(); // re-render to update line total display
}

function updateQty(uid, newQty) {
    const item = cart.find(i => i.uid === uid);
    if (!item) return;
    const val = parseFloat(newQty);
    if (isNaN(val) || val <= 0) {
        removeFromCart(uid);
        return;
    }
    item.qty = val;

    if (item.type === 'liquid') {
        if (val % 1 !== 0 && item.packaging_type !== 'loose') {
            item.packaging_type = 'loose';
            item.bottle_count = 0;
            item.unit = 'Ltrs';
            item.price = item.base_rate ? item.base_rate * 1 : 50;
        } else if (item.packaging_type === '1ltr' || item.packaging_type === '5ltr' || item.packaging_type === '1/2 ltr') {
            item.bottle_count = Math.floor(val);
            item.unit = 'Btls';
        }
    }

    calculateTotal();
    renderCart(); // re-render to update line total display
}


function updatePackaging(uid, newPkg) {
    const item = cart.find(i => i.uid === uid);
    if (!item) return;
    
    item.packaging_type = newPkg;
    const base_rate = item.base_rate || 0;

    if (newPkg === '1ltr') {
        item.bottle_count = Math.floor(item.qty);
        item.price = base_rate ? base_rate * 1 : 60;
        item.unit = 'Btls';
        if (!item.bottle_type || item.bottle_type === '5Ltr Can' || ['Harpic Bottle', 'Floorwash Bottle', 'Glass Cleaner Bottle', 'half Liter bottle'].includes(item.bottle_type)) {
             item.bottle_type = 'Water Bottle';
        }
    } else if (newPkg === '1/2 ltr') {
        item.bottle_count = Math.floor(item.qty);
        item.price = base_rate ? base_rate * 0.5 : 40;
        item.unit = 'Btls';
        if (!item.bottle_type || !['Harpic Bottle', 'Floorwash Bottle', 'Glass Cleaner Bottle', 'half Liter bottle'].includes(item.bottle_type)) {
            item.bottle_type = 'half Liter bottle';
        }
    } else if (newPkg === '5ltr') {
        item.bottle_count = Math.floor(item.qty);
        item.price = base_rate ? base_rate * 5 : 250;
        item.unit = 'Btls';
        item.bottle_type = '5Ltr Can';
    } else if (newPkg === 'loose') {
        item.bottle_count = 0;
        item.price = base_rate ? base_rate * 1 : 50;
        item.unit = 'Ltrs';
    }
    
    calculateTotal();
    renderCart();
}

function updateBottleCount(uid, count) {
    const item = cart.find(i => i.uid === uid);
    if (!item) return;
    item.bottle_count = parseInt(count) || 0;
    renderCart();
}

function updateBottleType(uid, newBtlType) {
    const item = cart.find(i => i.uid === uid);
    if (!item) return;
    item.bottle_type = newBtlType;
    renderCart();
}

function renderCart() {
    const container = document.getElementById('cart-items');
    if (cart.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: #A0AEC0; margin-top: 40px; font-size: 14px;">Tap products to add them to cart</div>';
        calculateTotal();
        return;
    }

    let html = '';
    cart.forEach(item => {
        const step = item.type === 'liquid' ? 'any' : '1';
        html += `
                <div style="padding:16px 0; border-bottom:1px solid #E2E8F0; display: flex; flex-direction: column; gap: 10px;">
                    <div style="font-weight:700; font-size:18px; color:#2D3748; word-break: break-word;">
                        ${escapeHTML(item.name)}
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; gap: 8px; flex-wrap: wrap;">
                        <div style="display:flex; align-items:center; gap:4px;">
                            <input type="number" step="${step}" min="0.01" value="${item.qty}" 
                                   style="width:70px; padding:6px; text-align:center; border:1px solid #CBD5E0; border-radius:4px; height:36px; font-weight:700; font-size:16px; outline:none;"
                                   onchange="updateQty('${item.uid}', this.value)">
                            <span style="font-size:14px; font-weight:600; color:#A0AEC0;">${item.unit}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:4px;">
                            <input type="number" step="any" min="0" value="${item.price}"
                                   style="width:85px; padding:6px; font-size:16px; font-weight:600; text-align:right; border:1px solid #CBD5E0; border-radius:4px; height:36px; outline:none;"
                                   onfocus="if(this.value==='0') this.value='';"
                                   onchange="updateRate('${item.uid}', this.value)">
                        </div>
                        <div style="font-size:18px; font-weight:bold; color:var(--primary); text-align: right; min-width: 70px;">
                            ₹${(item.price * item.qty).toFixed(2)}
                        </div>
                        <div>
                            <button class="btn-remove" style="background:#E53E3E; color:white; border:none; border-radius:4px; cursor:pointer; width:36px; height:36px; display:flex; align-items:center; justify-content:center; font-weight:bold; font-size:18px;" onclick="removeFromCart('${item.uid}')">X</button>
                        </div>
                    </div>
                    ${item.type === 'liquid' ? `
                    <div style="display:flex; gap: 8px; align-items: center; margin-top: 4px;">
                        <select style="padding: 6px; font-size: 14px; font-weight:600; border: 1px solid #CBD5E0; border-radius: 4px; height:36px;" onchange="updatePackaging('${item.uid}', this.value)">
                            <option value="1/2 ltr" ${item.packaging_type === '1/2 ltr' ? 'selected' : ''}>1/2 Ltr</option>
                            <option value="1ltr" ${item.packaging_type === '1ltr' ? 'selected' : ''}>1Ltr</option>
                            <option value="5ltr" ${item.packaging_type === '5ltr' ? 'selected' : ''}>5Ltr Can</option>
                            <option value="loose" ${item.packaging_type === 'loose' ? 'selected' : ''}>Loose</option>
                        </select>
                        ${item.packaging_type === '1/2 ltr' ? `
                        <select style="padding: 6px; font-size: 14px; font-weight:600; border: 1px solid #CBD5E0; border-radius: 4px; height:36px;" onchange="updateBottleType('${item.uid}', this.value)">
                            <option value="half Liter bottle" ${item.bottle_type === 'half Liter bottle' ? 'selected' : ''}>Half Liter Bottle</option>
                            <option value="Harpic Bottle" ${item.bottle_type === 'Harpic Bottle' ? 'selected' : ''}>Harpic Bottle</option>
                            <option value="Floorwash Bottle" ${item.bottle_type === 'Floorwash Bottle' ? 'selected' : ''}>Floorwash Bottle</option>
                            <option value="Glass Cleaner Bottle" ${item.bottle_type === 'Glass Cleaner Bottle' ? 'selected' : ''}>Glass Cleaner Bottle</option>
                        </select>` : ''}
                        ${item.packaging_type === '1ltr' ? `
                        <select style="padding: 6px; font-size: 14px; font-weight:600; border: 1px solid #CBD5E0; border-radius: 4px; height:36px;" onchange="updateBottleType('${item.uid}', this.value)">
                            <option value="Water Bottle" ${item.bottle_type === 'Water Bottle' ? 'selected' : ''}>Water Bottle</option>
                            <option value="Pharma Bottle" ${item.bottle_type === 'Pharma Bottle' ? 'selected' : ''}>Pharma Bottle</option>
                            <option value="Lotus Bottle" ${item.bottle_type === 'Lotus Bottle' ? 'selected' : ''}>Lotus Bottle</option>
                        </select>` : ''}
                    </div>
                    ` : ''}
                </div>
                `;
    });
    container.innerHTML = html;
    calculateTotal();
}

let subtotal = 0;
let finalTotal = 0;
let discount = 0;

function calculateTotal() {
    subtotal = cart.reduce((acc, item) => acc + (item.price * item.qty), 0);
    discount = parseFloat(document.getElementById('discount-input').value) || 0;
    const rawFinal = Math.max(0, subtotal - discount);
    finalTotal = Math.round(rawFinal);
    const roundOff = finalTotal - rawFinal;

    document.getElementById('cart-subtotal').innerText = `₹${subtotal.toFixed(2)}`;
    document.getElementById('cart-final-total').innerText = `₹${finalTotal.toFixed(2)}`;

    const roundupRow = document.getElementById('roundup-row');
    if (roundOff !== 0) {
        roundupRow.style.display = 'flex';
        document.getElementById('cart-roundup').innerText = `-(${Math.abs(roundOff).toFixed(2)})`;
    } else {
        roundupRow.style.display = 'none';
    }
}

let isSubmittingBill = false;
async function submitBill() {
    if (isSubmittingBill) return;
    if (cart.length === 0) {
        await Swal.fire('Cart is empty.');
        return;
    }
    const submitBtn = document.getElementById('submit-bill-btn');
    const originalText = submitBtn ? submitBtn.innerHTML : '';
    const paymentMode = document.getElementById('payment-mode').value;
    const payload = {
        shopkeeper_id: ACTIVE_CASHIER_ID,
        items: cart.map(i => ({ 
            id: i.id, 
            qty: i.qty, 
            price: i.price, 
            packaging_type: i.type === 'solid' ? 'other' : (i.packaging_type || 'loose'), 
            bottle_type: i.bottle_type || '', 
            bottle_count: i.bottle_count || 0 
        })),
        discount: discount,
        payment_mode: paymentMode
    };

    try {
        isSubmittingBill = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.style.opacity = '0.6';
            submitBtn.innerHTML = '⏳ Processing Bill...';
        }
        const res = await fetch('/api/bills', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
            cart = [];
            renderCart();
            document.getElementById('discount-input').value = 0;
            await loadBillForReceipt(data.bill_id, data.bill);
            if (data.bill) {
                prependFactoryBillToHistory(data.bill);
            } else {
                loadBillHistory();
            }
        } else {
            await Swal.fire(data.detail || 'Checkout failed.');
        }
    } catch (err) {
        await Swal.fire('Network/Server error during checkout.');
    } finally {
        isSubmittingBill = false;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.style.opacity = '1';
            submitBtn.innerHTML = originalText || 'Confirm & Print Bill';
        }
    }
}

async function loadBillHistory() {
    const container = document.getElementById('bill-history-container');
    try {
        const response = await fetch(`/api/bills/history?shopkeeper_id=${ACTIVE_CASHIER_ID}`);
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
                // No longer making the whole card clickable, since it contains the table and buttons directly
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
                            <button class="btn btn-small" style="background-color: #718096; color: white; width: 100%; display: flex; align-items: center; justify-content: center; gap: 4px;" onclick="loadBillForReceipt(${bill.id})">
                                 Print Void Receipt
                            </button>
                        ` : `
                            <div style="display: flex; gap: 6px; width: 100%;">
                                <button class="btn btn-secondary btn-small" style="flex: 1; padding: 6px;" onclick="revertBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">
                                    ↩ Edit
                                </button>
                                <button class="btn btn-destructive btn-small" style="flex: 1; padding: 6px;" onclick="cancelBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">
                                     Cancel
                                </button>
                                <button class="btn btn-small" style="background-color: var(--primary); color: white; flex: 1; padding: 6px; display: flex; align-items: center; justify-content: center;" onclick="loadBillForReceipt(${bill.id})">
                                     Preview
                                </button>
                            </div>
                        `;

                card.innerHTML = `
                            <div class="history-card-header" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; flex-wrap: wrap;">
                                <span style="${titleStyle}; font-size: 14px; font-weight: bold; color: #2D3748;">Bill #${bill.bill_number || bill.id}</span>
                                <div style="display: flex; align-items: center; gap: 6px;">
                                    ${badgeHtml}
                                    <span style="${priceStyle}; font-weight: bold; color: #38A169;">₹${bill.final_amount.toFixed(2)}</span>
                                </div>
                            </div>
                            <div class="history-card-details" style="margin-bottom: 6px;">
                                ${bill.timestamp} | ${bill.payment_mode}
                            </div>
                            ${itemsHtml}
                            <div style="display: flex; gap: 6px; flex-direction: column; margin-top: 10px;">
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
    const _swalRes20502 = await Swal.fire({ text: `Are you sure you want to revert Bill ${label}? The stock will be restored and you can edit the items in the cart.`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
    if (!_swalRes20502.isConfirmed) return;

    try {
        const response = await fetch(`/api/bills/${billId}/revert`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            // Load items into active cart. Map structure to factory cart item format
            cart = data.items.map(i => ({
                id: i.id,
                name: i.name,
                price: i.price,
                qty: i.qty,
                unit: 'Unit', // fallback unit
                type: 'solid' // fallback type
            }));
            const discountInput = document.getElementById('discount-input');
            if (discountInput) {
                discountInput.value = data.discount || 0;
            }
            renderCart();
            loadBillHistory();
            closeReceiptModal();
            closeRecentBillsModal();
        } else {
            await Swal.fire(data.detail || "Failed to revert bill");
        }
    } catch (err) {
        await Swal.fire("Error connecting to server.");
        console.error(err);
    }
}

async function cancelBillFromHistory(billId, displayNo) {
    const label = displayNo ? `#${displayNo}` : `#${billId}`;
    const _swalRes21960 = await Swal.fire({ text: `Are you sure you want to CANCEL Bill ${label}? The stock will be restored, and the bill will be marked as cancelled.`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
    if (!_swalRes21960.isConfirmed) return;

    try {
        const response = await fetch(`/api/bills/${billId}/revert`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            loadBillHistory();
            closeReceiptModal();
            closeRecentBillsModal();
        } else {
            await Swal.fire(data.detail || "Failed to cancel bill");
        }
    } catch (err) {
        await Swal.fire("Error connecting to server.");
        console.error(err);
    }
}

async function loadBillForReceipt(billId, preloadedBill = null) {
    try {
        let bill = preloadedBill;
        if (!bill) {
            const res = await fetch(`/api/bills/${billId}`);
            const data = await res.json();
            if (res.ok) {
                bill = data.bill;
            } else {
                await Swal.fire('Error loading receipt data.');
                return;
            }
        }
        
        activeBillData = bill;
        renderReceiptHTML(bill);
        
        const actionsContainer = document.getElementById('receipt-modal-actions');
        if (actionsContainer) {
            let actionsHtml = '';
            if (bill.is_cancelled) {
                actionsHtml = `
                    <button class="btn" style="background-color: #718096; color: white; width: 100%; padding: 10px;" onclick="printActiveBillBrowser()"> Print Void Receipt (Browser)</button>
                `;
            } else {
                actionsHtml = `
                    <div style="display: flex; gap: 10px; margin-bottom: 10px;">
                        <button class="btn" style="flex: 1; background-color: #2B6CB0; color: white; padding: 10px; font-size: 14px;" onclick="printActiveBillBluetooth()"> Print (BT)</button>
                        <button class="btn btn-secondary" style="flex: 1; background-color: #EDF2F7; border: 1px solid #CBD5E0; color: #2D3748; padding: 10px; font-size: 14px;" onclick="printActiveBillBrowser()"> Print (Web)</button>
                    </div>
                    <div style="display: flex; gap: 10px;">
                        <button class="btn btn-secondary" style="flex: 1; padding: 10px; font-size: 14px;" onclick="revertBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})"> ↩ Edit</button>
                        <button class="btn btn-destructive" style="flex: 1; padding: 10px; font-size: 14px; background: #E53E3E; color: white; border: none;" onclick="cancelBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})"> Cancel</button>
                    </div>
                `;
            }
            actionsContainer.innerHTML = actionsHtml;
        }
        
        closeRecentBillsModal();
        document.getElementById('receipt-preview-modal').classList.add('active');
    } catch (e) {
        await Swal.fire('Error loading receipt data.');
    }
}

function prependFactoryBillToHistory(bill) {
    const container = document.getElementById('bill-history-container');
    if (!container) return;
    if (container.textContent.includes('No recent bills') || container.textContent.includes('Loading...')) {
        container.innerHTML = '';
    }
    const card = document.createElement('div');
    card.className = 'history-card';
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
        <div style="display: flex; gap: 8px; margin-top: 10px;">
            <button class="btn btn-secondary btn-small" style="flex: 1; padding: 4px 8px; font-size: 11px;" onclick="loadBillForReceipt(${bill.id})">View / Print</button>
            <button class="btn btn-secondary btn-small" style="flex: 1; padding: 4px 8px; font-size: 11px;" onclick="revertBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">Edit</button>
            <button class="btn btn-destructive btn-small" style="flex: 1; padding: 4px 8px; font-size: 11px;" onclick="cancelBillFromHistory(${bill.id}, ${bill.bill_number || bill.id})">Cancel</button>
        </div>
    `;
    container.insertBefore(card, container.firstChild);
}

function renderReceiptHTML(bill) {
    const container = document.getElementById('receipt-container-preview');
    let itemsHtml = '';
    bill.items.forEach(item => {
        let pkgInfo = '';
        if (item.packaging_type && item.packaging_type !== 'loose' && item.packaging_type !== 'other') {
            pkgInfo = `(${item.packaging_type}${item.bottle_type ? ' - ' + item.bottle_type : ''})`;
        } else if (item.packaging_type === 'other') {
            pkgInfo = `(other)`;
        } else {
            pkgInfo = `(loose)`;
        }

        itemsHtml += `
                <div style="display: flex; flex-direction: column; font-size: 11px; margin-bottom: 6px;">
                    <div style="font-weight: bold; margin-bottom: 2px;">${escapeHTML(item.name)}</div>
                    <div style="display: flex; justify-content: space-between;">
                        <div style="flex: 2; color: #4A5568; font-size: 10px;">${pkgInfo}</div>
                        <div style="flex: 1; text-align: center;">${item.price.toFixed(2)}</div>
                        <div style="flex: 1; text-align: center;">${item.quantity}</div>
                        <div style="flex: 1.5; text-align: right;">${item.total.toFixed(2)}</div>
                    </div>
                </div>
                `;
    });

    container.innerHTML = `
            <div style="text-align: center; border-bottom: 1px dashed #000; padding-bottom: 8px; margin-bottom: 8px;">
                <h2 style="margin: 0; font-size: 16px;">PONNANGAI</h2>
                <h2 style="margin: 0; font-size: 16px;">ENTERPRISES</h2>
                <p style="margin: 2px 0; font-size: 11px;">Factory Outlet Sales</p>
                <p style="margin: 2px 0; font-size: 11px;">Date: ${bill.timestamp}</p>
                <p style="margin: 2px 0; font-size: 11px;">Bill No: #${bill.bill_number} | Mode: ${bill.payment_mode}</p>
            </div>
            <div style="border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 8px; font-weight: bold; display: flex; font-size: 11px;">
                <div style="flex: 2;">Item</div>
                <div style="flex: 1; text-align: center;">Rate</div>
                <div style="flex: 1; text-align: center;">Qty</div>
                <div style="flex: 1.5; text-align: right;">Amount</div>
            </div>
            <div style="border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 8px;">
                ${itemsHtml}
            </div>
            <div style="font-size: 12px; display: flex; flex-direction: column; gap: 3px; align-items: flex-end; margin-bottom: 8px;">
                <div>subtotal: ₹${bill.total_amount.toFixed(2)}</div>
                ${bill.discount > 0 ? `<div>discount: ₹${bill.discount.toFixed(2)}</div>` : ''}
                <div style="font-weight: bold; font-size: 14px;">total paid: ₹${bill.final_amount.toFixed(2)}</div>
            </div>
            <div style="text-align: center; font-size: 11px; margin-top: 10px;">
                <p style="margin: 0; font-weight: bold;">Thank You! Visit Again</p>
                <p style="margin: 2px 0; font-size: 9px;">Cashier: ${bill.cashier_name}</p>
            </div>
            `;

    document.getElementById('receipt-container').innerHTML = container.innerHTML;
}

function closeReceiptModal() {
    document.getElementById('receipt-preview-modal').classList.remove('active');
    activeBillData = null;
}

// Printer Bluetooth logic
function openPrinterModal() { document.getElementById('printer-settings-modal').classList.add('active'); }
function closePrinterModal() { document.getElementById('printer-settings-modal').classList.remove('active'); }

// --- Web Bluetooth Direct ESC/POS Driverless Engine ---

async function connectToDevice(device) {
    const statusText = document.getElementById('bt-status-text');
    statusText.innerHTML = `<span style="color: #D69E2E;">🟡 Connecting to ${escapeHTML(device.name || 'Printer')}...</span>`;

    bluetoothDevice = device;
    bluetoothDevice.addEventListener('gattserverdisconnected', onDisconnected);

    const server = await bluetoothDevice.gatt.connect();
    statusText.innerHTML = '<span style="color: #D69E2E;">🟡 Discovering printer services...</span>';

    let service = null;
    const serviceUUIDs = [
        '0000ffe0-0000-1000-8000-00805f9b34fb', // Standard BLE Serial
        '000018f0-0000-1000-8000-00805f9b34fb', // Standard Bluetooth Thermal printer service
        '49535343-fe7d-4ae5-8fa9-9fafd205e455'  // Microchip BLE module
    ];

    for (const uuid of serviceUUIDs) {
        try {
            service = await server.getPrimaryService(uuid);
            if (service) break;
        } catch (e) {
            console.log(`Service ${uuid} not discovered, checking next service...`);
        }
    }

    if (!service) {
        try {
            const services = await server.getPrimaryServices();
            if (services.length > 0) {
                service = services[0];
            }
        } catch (e) {
            console.error("Failed to inspect primary services", e);
        }
    }

    if (!service) {
        throw new Error("No print service discovered on this Niyama device.");
    }

    statusText.innerHTML = '<span style="color: #D69E2E;">🟡 Initializing data channel...</span>';
    const characteristics = await service.getCharacteristics();
    for (const char of characteristics) {
        if (char.properties.write || char.properties.writeWithoutResponse) {
            printCharacteristic = char;
            break;
        }
    }

    if (!printCharacteristic) {
        throw new Error("No write capability found on this Niyama device.");
    }

    statusText.innerHTML = `<span style="color: #48BB78; font-weight: bold;">🟢 Connected to ${escapeHTML(bluetoothDevice.name)}</span>`;
    document.getElementById('header-printer-status').innerText = 'Connected';
    document.getElementById('bt-test-btn').style.display = 'inline-block';
}

async function connectBluetooth() {
    const statusText = document.getElementById('bt-status-text');
    statusText.innerHTML = '<span style="color: #D69E2E;">🟡 Connecting...</span>';
    try {
        if (!navigator.bluetooth) {
            throw new Error("Web Bluetooth API is not supported in this browser.");
        }

        const options = {
            acceptAllDevices: true,
            optionalServices: [
                '0000ffe0-0000-1000-8000-00805f9b34fb',
                '000018f0-0000-1000-8000-00805f9b34fb',
                '49535343-fe7d-4ae5-8fa9-9fafd205e455'
            ]
        };

        const device = await navigator.bluetooth.requestDevice(options);
        await connectToDevice(device);
    } catch (err) {
        console.error("Bluetooth connection failed", err);
        statusText.innerHTML = `<span style="color: #E53E3E; font-weight: bold;"> Connection Failed</span>`;
        document.getElementById('header-printer-status').innerText = 'Disconnected';
        printCharacteristic = null;
        bluetoothDevice = null;
    }
}

async function autoConnectBluetooth() {
    if (!navigator.bluetooth || !navigator.bluetooth.getDevices) {
        return;
    }
    const statusText = document.getElementById('bt-status-text');
    try {
        const devices = await navigator.bluetooth.getDevices();
        if (devices.length > 0) {
            statusText.innerHTML = `<span style="color: #D69E2E;">🟡 Auto-connecting to paired printer...</span>`;
            await connectToDevice(devices[0]);
        }
    } catch (err) {
        console.error("Auto-connect failed", err);
        statusText.innerHTML = '<span style="color: #718096; font-weight: bold;"> Disconnected</span>';
    }
}

function onDisconnected() {
    const statusText = document.getElementById('bt-status-text');
    statusText.innerHTML = '<span style="color: #718096; font-weight: bold;"> Disconnected</span>';
    document.getElementById('header-printer-status').innerText = 'Disconnected';
    printCharacteristic = null;
    bluetoothDevice = null;
    document.getElementById('bt-test-btn').style.display = 'none';
    // Auto-reconnect in 2 seconds
    setTimeout(autoConnectBluetooth, 2000);
}

// --- Lightweight ESC/POS Command Packetizer ---
class EscPosEncoder {
    constructor(charLimit = 32) { // Defaulting to 32 chars for 58mm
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
            this.addRaw([0x1D, 0x21, 0x11]); // Double height + width
        } else {
            this.addRaw([0x1D, 0x21, 0x00]); // Normal size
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

async function sendPrintData(bytes) {
    const statusText = document.getElementById('bt-status-text');
    if (!printCharacteristic) {
        await Swal.fire("Niyama printer is not connected. Connect via Bluetooth first!");
        return;
    }

    statusText.innerHTML = '<span style="color: #D69E2E; font-weight: bold;">🟡 Sending to printer...</span>';
    const CHUNK_SIZE = 20;
    try {
        for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
            const chunk = bytes.slice(i, i + CHUNK_SIZE);
            await printCharacteristic.writeValue(chunk);
            await new Promise(resolve => setTimeout(resolve, 35));
        }
        statusText.innerHTML = `<span style="color: #48BB78; font-weight: bold;">🟢 Connected to ${escapeHTML(bluetoothDevice.name)}</span>`;
    } catch (err) {
        console.error("Wireless printing failed", err);
        statusText.innerHTML = `<span style="color: #E53E3E; font-weight: bold;"> Print Failed: ${err.message || err}</span>`;
    }
}

async function printTestReceipt() {
    const encoder = new EscPosEncoder(32);
    encoder.init();
    encoder.align('center').bold(true).fontSize('double').line("Niyama POS").fontSize('normal').bold(false);
    encoder.divider();
    encoder.bold(true).line("Bluetooth Pairing Success!").bold(false);
    encoder.line("Your thermal printer is");
    encoder.line("fully connected & ready.");
    encoder.divider();
    encoder.feed(5);
    encoder.addRaw([0x1D, 0x56, 0x42, 0x00]);

    await sendPrintData(encoder.getBytes());
}

async function printActiveBillBluetooth() {
    if (!printCharacteristic || !activeBillData) {
        await Swal.fire("Printer not connected or no active bill to print.");
        return;
    }
    try {
        let bill = activeBillData;
        const encoder = new EscPosEncoder(32); // Use 32 char limit as standard

        encoder.init();
        encoder.header("PONNANGAI");
        encoder.header("ENTERPRISES");
        encoder.align('center').line("Factory Outlet Sales");
        encoder.align('left');

        encoder.row(`Bill: #${bill.bill_number}`, bill.timestamp);
        encoder.line(`Cashier: ${bill.cashier_name} | Mode: ${bill.payment_mode}`);
        encoder.divider();

        encoder.itemRow("Item", "Qty", "Amount");
        encoder.divider();

        for (let item of bill.items) {
            let qtyStr = `${item.quantity}`;
            let amtStr = `${item.total.toFixed(2)}`;
            encoder.itemRow(item.name, qtyStr, amtStr);
        }

        encoder.divider();

        encoder.row("Subtotal:", `${bill.total_amount.toFixed(2)}`);
        if (bill.discount > 0) {
            encoder.row("Discount:", `${bill.discount.toFixed(2)}`);
        }
        encoder.bold(true).row("Total Paid:", `Rs.${bill.final_amount.toFixed(2)}`).bold(false);

        encoder.feed(1).align('center').line("Thank You! Visit Again");
        encoder.feed(5);
        encoder.addRaw([0x1D, 0x56, 0x42, 0x00]); // Paper Cut

        await sendPrintData(encoder.getBytes());
    } catch (err) {
        console.error("Failed to compile receipt", err);
    }
}

function printActiveBillBrowser() {
    window.print();
}

function getTodayString() {
    const d = new Date();
    let month = '' + (d.getMonth() + 1), day = '' + d.getDate(), year = d.getFullYear();
    if (month.length < 2) month = '0' + month;
    if (day.length < 2) day = '0' + day;
    return [year, month, day].join('-');
}

async function downloadPosReport(type) {
    const today = getTodayString();
    let start = today;
    let end = today;

    if (type === 'range') {
        const { value: s } = await Swal.fire({ title: "Enter Start Date (YYYY-MM-DD):", inputValue: today, input: 'text', showCancelButton: true });
        if (!s) return;
        const { value: e } = await Swal.fire({ title: "Enter End Date (YYYY-MM-DD):", inputValue: today, input: 'text', showCancelButton: true });
        if (!e) return;
        start = s;
        end = e;
    }

    window.location.href = `/api/reports/daily/export?shopkeeper_id=${ACTIVE_CASHIER_ID}&start_date=${start}&end_date=${end}`;
}

window.addEventListener('load', () => {
    loadBillHistory();
});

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
            if (m.classList.contains('active')) {
                if (m.id === 'printer-settings-modal' && typeof closePrinterModal === 'function') closePrinterModal();
                else if (m.id === 'receipt-preview-modal' && typeof closeReceiptModal === 'function') closeReceiptModal();
                else if (m.id === 'product-add-modal' && typeof closeProductPopup === 'function') closeProductPopup();
                else if (m.id === 'recent-bills-modal' && typeof closeRecentBillsModal === 'function') closeRecentBillsModal();
                else m.classList.remove('active');
            }
        });
    }
});

// Modal state for Product Confirmation
let pendingProductData = null;

function openRecentBillsModal() {
    const modal = document.getElementById('recent-bills-modal');
    modal.classList.add('active');
    loadBillHistory(); // To ensure it's up to date when opened
}

function closeRecentBillsModal() {
    document.getElementById('recent-bills-modal').classList.remove('active');
}

function handleLiquidCardClick(el) {
    if (!el) return;
    const d = el.dataset;
    openLiquidPopup(Number(d.id), d.name, Number(d.price), Number(d.rateQty || 0), d.image || '');
}

function handleSolidCardClick(el) {
    if (!el) return;
    const d = el.dataset;
    openSolidPopup(Number(d.id), d.name, Number(d.price), d.unit, d.image || '');
}

function openSolidPopup(id, name, price, unit, imagePath) {
    pendingProductData = { type: 'solid', id, name, base_price: price, unit: unit };
    document.getElementById('popup-product-name').textContent = name;
    document.getElementById('popup-liquid-options').style.display = 'none';
    document.getElementById('popup-qty').value = 1;
    document.getElementById('popup-qty').step = "1";
    document.getElementById('popup-rate').value = price;
    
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
    updatePopupTotal();

    document.getElementById('product-add-modal').classList.add('active');
}

function openLiquidPopup(id, name, price, rate_qty, imagePath) {
    pendingProductData = { type: 'liquid', id, name, base_price: price, rate_qty: rate_qty };
    document.getElementById('popup-product-name').textContent = name;
    
    document.getElementById('popup-liquid-options').style.display = 'flex';
    document.getElementById('popup-bottle-type-container').style.display = 'flex';
    document.getElementById('popup-qty').value = 1;
    document.getElementById('popup-qty').step = "any";
    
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

    document.getElementById('popup-packaging').value = '1ltr';
    popupPackagingChanged();

    document.getElementById('product-add-modal').classList.add('active');
}

function popupPackagingChanged() {
    if (!pendingProductData || pendingProductData.type !== 'liquid') return;
    
    const pkg = document.getElementById('popup-packaging').value;
    const bottleSelect = document.getElementById('popup-bottle-type');
    const bottleContainer = document.getElementById('popup-bottle-type-container');
    
    const base_rate = (pendingProductData.rate_qty && pendingProductData.base_price) 
        ? (pendingProductData.base_price / pendingProductData.rate_qty) 
        : 0;
        
    let newRate = 0;
    bottleSelect.innerHTML = '';
    bottleContainer.style.display = 'flex';
    
    const qtyInput = document.getElementById('popup-qty');

    if (pkg === '1ltr') {
        newRate = base_rate ? base_rate * 1 : 60;
        qtyInput.step = "1";
        qtyInput.value = Math.floor(qtyInput.value || 1);
        bottleSelect.innerHTML = `
            <option value="Water Bottle">Water Bottle</option>
            <option value="Pharma Bottle">Pharma Bottle</option>
            <option value="Lotus Bottle">Lotus Bottle</option>
        `;
    } else if (pkg === '1/2 ltr') {
        newRate = base_rate ? base_rate * 0.5 : 40;
        qtyInput.step = "1";
        qtyInput.value = Math.floor(qtyInput.value || 1);
        bottleSelect.innerHTML = `
            <option value="half Liter bottle">Half Liter Bottle</option>
            <option value="Harpic Bottle">Harpic Bottle</option>
            <option value="Floorwash Bottle">Floorwash Bottle</option>
            <option value="Glass Cleaner Bottle">Glass Cleaner Bottle</option>
        `;
    } else if (pkg === '5ltr') {
        newRate = base_rate ? base_rate * 5 : 250;
        qtyInput.step = "1";
        qtyInput.value = Math.floor(qtyInput.value || 1);
        bottleSelect.innerHTML = `<option value="5Ltr Can">5Ltr Can</option>`;
    } else if (pkg === 'loose') {
        newRate = base_rate ? base_rate * 1 : 50;
        qtyInput.step = "any";
        bottleContainer.style.display = 'none';
    }
    
    document.getElementById('popup-rate').value = newRate;
    updatePopupTotal();
}

function updatePopupTotal() {
    const qty = parseFloat(document.getElementById('popup-qty').value) || 0;
    const rate = parseFloat(document.getElementById('popup-rate').value) || 0;
    document.getElementById('popup-total').textContent = `₹${(qty * rate).toFixed(2)}`;
}

function closeProductPopup() {
    document.getElementById('product-add-modal').classList.remove('active');
    pendingProductData = null;
}

function confirmAddToCart() {
    if (!pendingProductData) return;
    
    const qty = parseFloat(document.getElementById('popup-qty').value) || 1;
    const rate = parseFloat(document.getElementById('popup-rate').value) || 0;
    
    if (pendingProductData.type === 'solid') {
        const existing = cart.find(i => i.id === pendingProductData.id);
        if (existing) {
            existing.qty += qty;
            existing.price = rate;
        } else {
            cart.push({ 
                uid: Date.now().toString() + Math.random().toString().slice(2, 6), 
                id: pendingProductData.id, 
                name: pendingProductData.name, 
                price: rate, 
                qty: qty, 
                unit: pendingProductData.unit, 
                type: 'solid' 
            });
        }
    } else if (pendingProductData.type === 'liquid') {
        const pkg = document.getElementById('popup-packaging').value;
        const bottle = document.getElementById('popup-bottle-type').value;
        const bottle_count = pkg === 'loose' ? 0 : Math.floor(qty);
        const base_rate = (pendingProductData.rate_qty && pendingProductData.base_price) ? (pendingProductData.base_price / pendingProductData.rate_qty) : 0;
        
        const existing = cart.find(i => i.id === pendingProductData.id && i.packaging_type === pkg);
        if (existing) {
            existing.qty += qty;
            existing.price = rate; 
            existing.bottle_count += bottle_count;
            if (pkg !== 'loose' && bottle) existing.bottle_type = bottle;
        } else {
            cart.push({ 
                uid: Date.now().toString() + Math.random().toString().slice(2, 6), 
                id: pendingProductData.id, 
                name: pendingProductData.name, 
                price: rate, 
                qty: qty, 
                unit: pkg === 'loose' ? 'Ltrs' : 'Btls', 
                type: 'liquid', 
                packaging_type: pkg, 
                bottle_type: bottle || '', 
                bottle_count: bottle_count, 
                base_rate: base_rate 
            });
        }
    }
    
    renderCart();
    closeProductPopup();
}




document.addEventListener('click', function (e) {
    if (e.target.classList.contains('modal-overlay')) {
        const m = e.target;
        if (m.id === 'printer-settings-modal' && typeof closePrinterModal === 'function') closePrinterModal();
        else if (m.id === 'receipt-preview-modal' && typeof closeReceiptModal === 'function') closeReceiptModal();
        else if (m.id === 'product-add-modal' && typeof closeProductPopup === 'function') closeProductPopup();
        else if (m.id === 'recent-bills-modal' && typeof closeRecentBillsModal === 'function') closeRecentBillsModal();
        else m.classList.remove('active');
    }
});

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
            card.dataset.name ||
            card.dataset.productName ||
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