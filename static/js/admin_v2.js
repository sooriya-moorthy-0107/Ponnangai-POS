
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


        function toggleSessionDetails(sessionId) {
            const el = document.getElementById(`session-details-${sessionId}`);
            if (el) {
                el.style.display = el.style.display === 'none' ? 'block' : 'none';
            }
        }



        function formatDateToYYYYMMDD(date) {
            const yyyy = date.getFullYear();
            let mm = date.getMonth() + 1;
            let dd = date.getDate();
            if (dd < 10) dd = '0' + dd;
            if (mm < 10) mm = '0' + mm;
            return yyyy + '-' + mm + '-' + dd;
        }

        function getTodayDate() {
            return formatDateToYYYYMMDD(new Date());
        }

        function getWeekDateRange() {
            const now = new Date();
            const dayOfWeek = now.getDay();
            const diff = now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1);
            const monday = new Date(now);
            monday.setDate(diff);
            return {
                start: formatDateToYYYYMMDD(monday),
                end: formatDateToYYYYMMDD(new Date())
            };
        }

        function getMonthDateRange() {
            const now = new Date();
            const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
            return {
                start: formatDateToYYYYMMDD(firstDay),
                end: formatDateToYYYYMMDD(now)
            };
        }

        let reportMode = 'today';

        function setReportMode(mode) {
            reportMode = mode;
            const buttons = {
                'today': document.getElementById('btn-report-today'),
                'week': document.getElementById('btn-report-week'),
                'month': document.getElementById('btn-report-month'),
                'range': document.getElementById('btn-report-range')
            };

            for (const [key, btn] of Object.entries(buttons)) {
                if (!btn) continue;
                if (key === mode) {
                    btn.style.background = 'var(--primary)';
                    btn.style.color = 'white';
                    btn.className = 'btn';
                } else {
                    btn.style.background = '';
                    btn.style.color = '';
                    btn.className = 'btn btn-secondary';
                }
            }

            const todayContainer = document.getElementById('report-date-today-container');
            const rangeContainer = document.getElementById('report-date-range-container');
            const periodLabel = document.getElementById('report-period-label');

            if (mode === 'today') {
                if (todayContainer) todayContainer.style.display = 'block';
                if (rangeContainer) rangeContainer.style.display = 'none';
                if (periodLabel) periodLabel.innerText = '';
            } else if (mode === 'week') {
                if (todayContainer) todayContainer.style.display = 'none';
                if (rangeContainer) rangeContainer.style.display = 'flex';
                const weekRange = getWeekDateRange();
                const startDateEl = document.getElementById('report-start-date');
                const endDateEl = document.getElementById('report-end-date');
                if (startDateEl) startDateEl.value = weekRange.start;
                if (endDateEl) endDateEl.value = weekRange.end;
                if (periodLabel) periodLabel.innerText = '(Current Week: Mon - Today)';
            } else if (mode === 'month') {
                if (todayContainer) todayContainer.style.display = 'none';
                if (rangeContainer) rangeContainer.style.display = 'flex';
                const monthRange = getMonthDateRange();
                const startDateEl = document.getElementById('report-start-date');
                const endDateEl = document.getElementById('report-end-date');
                if (startDateEl) startDateEl.value = monthRange.start;
                if (endDateEl) endDateEl.value = monthRange.end;
                if (periodLabel) periodLabel.innerText = '(Current Month: 1st - Today)';
            } else {
                if (todayContainer) todayContainer.style.display = 'none';
                if (rangeContainer) rangeContainer.style.display = 'flex';
                if (periodLabel) periodLabel.innerText = '(Custom Range)';
            }
        }

        document.addEventListener('DOMContentLoaded', () => {
            const todayStr = getTodayDate();
            const dateInput = document.getElementById('report-date-today');
            if (dateInput) dateInput.value = todayStr;
            const startDate = document.getElementById('report-start-date');
            if (startDate) startDate.value = todayStr;
            const endDate = document.getElementById('report-end-date');
            if (endDate) endDate.value = todayStr;

            // Restore active shop table in inventory tab
            try {
                const savedShopId = localStorage.getItem('selected_admin_shop');
                if (savedShopId && document.getElementById('inventory-table-wrapper-' + savedShopId)) {
                    showInventory(savedShopId);
                }
            } catch (e) {}
        });

        function getReportDates() {
            if (reportMode === 'today') {
                const dateEl = document.getElementById('report-date-today');
                const d = (dateEl && dateEl.value) ? dateEl.value : getTodayDate();
                return { start: d, end: d };
            } else {
                const sEl = document.getElementById('report-start-date');
                const eEl = document.getElementById('report-end-date');
                return {
                    start: (sEl && sEl.value) ? sEl.value : getTodayDate(),
                    end: (eEl && eEl.value) ? eEl.value : getTodayDate()
                };
            }
        }

        let isFetchingDailyReport = false;
        async function fetchDailyReport() {
            if (isFetchingDailyReport) return;

            const shopId = document.getElementById('report-shop').value;
            const dates = getReportDates();

            if (!shopId || !dates.start || !dates.end) {
                await Swal.fire("Please select a shop and ensure dates are valid.");
                return;
            }

            const btn = document.getElementById('btn-generate-report');
            const originalBtnHtml = btn ? btn.innerHTML : 'Generate Report';

            try {
                isFetchingDailyReport = true;
                if (btn) {
                    btn.disabled = true;
                    btn.style.opacity = '0.7';
                    btn.style.cursor = 'not-allowed';
                    btn.innerHTML = `<span style="display:inline-block; width:12px; height:12px; border:2px solid #fff; border-top-color:transparent; border-radius:50%; animation: spin 0.8s linear infinite; vertical-align:middle; margin-right:6px;"></span> Generating...`;
                }

                const res = await fetch(`/api/reports/daily?shopkeeper_id=${shopId}&start_date=${dates.start}&end_date=${dates.end}`);
                let data = null;
                try {
                    data = await res.json();
                } catch (e) {
                    data = null;
                }

                if (res.ok && data) {
                    const hasSales = data.data && data.data.length > 0;
                    const hasExpenses = data.expense_transactions && data.expense_transactions.length > 0;

                    if (!hasSales && !hasExpenses) {
                        document.getElementById('report-results').style.display = 'none';
                        document.getElementById('report-empty').style.display = 'block';
                    } else {
                        document.getElementById('report-empty').style.display = 'none';
                        document.getElementById('report-results').style.display = 'block';

                        // 1. KPI Financial Highlights Cards
                        const kpiCards = document.getElementById('report-kpi-cards');
                        if (kpiCards) {
                            const totalRev = Number(data.total_revenue || 0);
                            const totalExp = Number(data.total_expenses || 0);
                            const netProfit = Number(data.net_profit || (totalRev - totalExp));
                            const drawerCash = Number(data.expected_drawer_cash || 0);
                            const expCount = (data.expense_transactions || []).length;

                            kpiCards.innerHTML = `
                                <div style="background: #EBF8FF; border: 1px solid #BEE3F8; border-radius: 8px; padding: 14px;">
                                    <div style="font-size: 11px; font-weight: 700; color: #2B6CB0; text-transform: uppercase; letter-spacing: 0.5px;">Total Sales Revenue</div>
                                    <div style="font-size: 22px; font-weight: bold; color: #2B6CB0; margin-top: 4px;">₹${totalRev.toFixed(2)}</div>
                                    <div style="font-size: 11px; color: #4A5568; margin-top: 2px;">Cash, UPI & Card sales</div>
                                </div>
                                <div style="background: #FFF5F5; border: 1px solid #FED7D7; border-radius: 8px; padding: 14px;">
                                    <div style="font-size: 11px; font-weight: 700; color: #C53030; text-transform: uppercase; letter-spacing: 0.5px;">Total Shop Expenses</div>
                                    <div style="font-size: 22px; font-weight: bold; color: #C53030; margin-top: 4px;">₹${totalExp.toFixed(2)}</div>
                                    <div style="font-size: 11px; color: #4A5568; margin-top: 2px;">${expCount} recorded expense${expCount === 1 ? '' : 's'}</div>
                                </div>
                                <div style="background: ${netProfit >= 0 ? '#F0FFF4' : '#FFF5F5'}; border: 1px solid ${netProfit >= 0 ? '#C6F6D5' : '#FED7D7'}; border-radius: 8px; padding: 14px;">
                                    <div style="font-size: 11px; font-weight: 700; color: ${netProfit >= 0 ? '#276749' : '#C53030'}; text-transform: uppercase; letter-spacing: 0.5px;">Net Profit / Balance</div>
                                    <div style="font-size: 22px; font-weight: bold; color: ${netProfit >= 0 ? '#276749' : '#C53030'}; margin-top: 4px;">₹${netProfit.toFixed(2)}</div>
                                    <div style="font-size: 11px; color: #4A5568; margin-top: 2px;">Sales Revenue minus Expenses</div>
                                </div>
                                <div style="background: #F7FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px;">
                                    <div style="font-size: 11px; font-weight: 700; color: #4A5568; text-transform: uppercase; letter-spacing: 0.5px;">Expected Drawer Cash</div>
                                    <div style="font-size: 22px; font-weight: bold; color: #2D3748; margin-top: 4px;">₹${drawerCash.toFixed(2)}</div>
                                    <div style="font-size: 11px; color: #718096; margin-top: 2px;">Drawer float after handovers</div>
                                </div>
                            `;
                        }

                        // 2. Top Revenue & Breakdown Bar
                        if (data.revenue_breakdown) {
                            document.getElementById('report-top-revenue').innerHTML = `
                                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                                    <div>
                                        <span style="font-weight: bold; font-size: 15px;">Shop: ${escapeHTML(data.shop_name || 'Selected Shop')}</span>
                                        <span style="font-size: 12px; color: #4A5568; margin-left: 8px;">(${dates.start} to ${dates.end})</span>
                                    </div>
                                    <div style="font-size: 13px; font-weight: normal; color: #4A5568;">
                                        <span style="margin-left: 12px;">Cash: <strong>₹${Number(data.revenue_breakdown.Cash || 0).toFixed(2)}</strong></span>
                                        <span style="margin-left: 12px;">UPI: <strong>₹${Number(data.revenue_breakdown.UPI || 0).toFixed(2)}</strong></span>
                                        <span style="margin-left: 12px;">Card: <strong>₹${Number(data.revenue_breakdown.Card || 0).toFixed(2)}</strong></span>
                                    </div>
                                </div>
                            `;
                        }

                        // 3. Product Sales Table
                        const tbody = document.getElementById('report-table-body');
                        const thead = document.querySelector('#report-table thead tr');
                        tbody.innerHTML = '';

                        thead.innerHTML = `
                            <th>Product Name</th>
                            <th>Bottle Type</th>
                            <th>Packaging Type</th>
                            <th style="text-align: right;">Total Quantity Sold</th>
                            <th style="text-align: right;">Total Revenue (Rs)</th>
                        `;

                        if (hasSales) {
                            let totalRev = 0;
                            data.data.forEach(row => {
                                totalRev += row.total_revenue;
                                const tr = document.createElement('tr');
                                tr.innerHTML = `
                                    <td><strong>${escapeHTML(row.product)}</strong></td>
                                    <td>${row.bottle_type !== 'N/A' ? escapeHTML(row.bottle_type) : '<span style="color:#A0AEC0;">-</span>'}</td>
                                    <td>
                                        <span style="font-size: 11px; padding: 2px 6px; border-radius: 4px; font-weight: bold; text-transform: uppercase; ${row.packaging === 'bottle' ? 'background: #EBF8FF; color: #2B6CB0;' : 'background: #EDF2F7; color: #4A5568;'}">
                                            ${escapeHTML(row.packaging)}
                                        </span>
                                    </td>
                                    <td style="text-align: right; font-weight: 600;">${row.total_quantity.toFixed(2)}</td>
                                    <td style="text-align: right; color: var(--primary); font-weight: bold;">₹${row.total_revenue.toFixed(2)}</td>
                                `;
                                tbody.appendChild(tr);
                            });

                            const sumRow = document.createElement('tr');
                            sumRow.style.backgroundColor = '#EBF8FF';
                            sumRow.innerHTML = `
                                <td colspan="4" style="text-align: right; font-weight: bold; color: #2B6CB0;">Total Sales Revenue:</td>
                                <td style="text-align: right; font-weight: bold; color: var(--primary);">₹${totalRev.toFixed(2)}</td>
                            `;
                            tbody.appendChild(sumRow);
                        } else {
                            tbody.innerHTML = `
                                <tr style="background-color: #F7FAFC;">
                                    <td colspan="5" style="text-align: center; color: #718096; padding: 16px;">No product sales recorded in this period.</td>
                                </tr>
                            `;
                        }

                        // Cash Drawer Reconciliation rows in Sales Table
                        if (data.revenue_breakdown) {
                            const cashSales = Number(data.revenue_breakdown.Cash || 0);
                            const openingBal = Number(data.opening_balance || 0);
                            const totalExp = Number(data.total_cash_out || 0);
                            const totalColl = Number(data.total_collected || 0);
                            const otherIn = Number(data.total_cash_in || 0);
                            const netGen = (typeof data.net_cash_generated !== 'undefined') ? Number(data.net_cash_generated) : (cashSales + otherIn - totalExp);
                            const drawerCash = (typeof data.expected_drawer_cash !== 'undefined') ? Number(data.expected_drawer_cash) : (openingBal + netGen - totalColl);

                            let breakDownHtml = `
                                <tr style="background-color: #F7FAFC;"><td colspan="4" style="text-align: right; color: #4A5568;">Cash Sales:</td><td style="text-align: right;">₹${cashSales.toFixed(2)}</td></tr>
                                <tr style="background-color: #F7FAFC;"><td colspan="4" style="text-align: right; color: #4A5568;">UPI Sales:</td><td style="text-align: right;">₹${Number(data.revenue_breakdown.UPI || 0).toFixed(2)}</td></tr>
                                <tr style="background-color: #F7FAFC;"><td colspan="4" style="text-align: right; color: #4A5568;">Card Sales:</td><td style="text-align: right;">₹${Number(data.revenue_breakdown.Card || 0).toFixed(2)}</td></tr>
                                <tr style="background-color: #FFF5F5;"><td colspan="4" style="text-align: right; color: #C53030; font-weight: 600;">Shop Expenses (Cash OUT):</td><td style="text-align: right; color: #C53030; font-weight: 600;">-₹${totalExp.toFixed(2)}</td></tr>
                            `;
                            if (otherIn > 0) {
                                breakDownHtml += `<tr style="background-color: #F7FAFC;"><td colspan="4" style="text-align: right; color: #319795;">Other Money IN:</td><td style="text-align: right; color: #319795;">+₹${otherIn.toFixed(2)}</td></tr>`;
                            }
                            breakDownHtml += `
                                <tr style="background-color: #EBF8FF;"><td colspan="4" style="text-align: right; font-weight: bold; color: #2B6CB0;">Net Cash Generated (Drawer):</td><td style="text-align: right; font-weight: bold; color: #2B6CB0;">₹${netGen.toFixed(2)}</td></tr>
                            `;
                            if (totalColl > 0) {
                                breakDownHtml += `
                                    <tr style="background-color: #FFFAF0;"><td colspan="4" style="text-align: right; font-weight: 600; color: #DD6B20;">Cash Handover to Owner / Pickup:</td><td style="text-align: right; font-weight: 600; color: #DD6B20;">-₹${totalColl.toFixed(2)}</td></tr>
                                `;
                            }
                            if (openingBal > 0) {
                                breakDownHtml += `
                                    <tr style="background-color: #F7FAFC;"><td colspan="4" style="text-align: right; color: #718096;">Starting Float (Opening Balance):</td><td style="text-align: right; color: #718096;">+₹${openingBal.toFixed(2)}</td></tr>
                                `;
                            }
                            breakDownHtml += `
                                <tr style="background-color: #F0FFF4;"><td colspan="4" style="text-align: right; font-weight: bold; color: #2F855A; font-size: 15px;">Expected Cash in Drawer:</td><td style="text-align: right; font-weight: bold; color: #2F855A; font-size: 15px;">₹${drawerCash.toFixed(2)}</td></tr>
                            `;
                            tbody.insertAdjacentHTML('beforeend', breakDownHtml);
                        }

                        // Bottle Counts
                        const bottleCountsDiv = document.getElementById('report-bottle-counts');
                        if (bottleCountsDiv) {
                            let bcHtml = '<strong>Bottle Counts:</strong> ';
                            let hasBottles = false;
                            if (data.bottle_counts) {
                                for (const [type, count] of Object.entries(data.bottle_counts)) {
                                    if (count > 0) {
                                        bcHtml += `<span style="margin-left: 8px; padding: 2px 8px; background: #CBD5E0; border-radius: 12px; font-size: 12px;">${escapeHTML(type)} = ${count}</span>`;
                                        hasBottles = true;
                                    }
                                }
                            }
                            bottleCountsDiv.innerHTML = hasBottles ? bcHtml : '';
                        }

                        // 4. Daily Expense Log & Breakdown Section
                        const expBadge = document.getElementById('expense-count-badge');
                        const expTotalDisplay = document.getElementById('expense-total-display');
                        const totalExp = Number(data.total_expenses || 0);
                        const expList = data.expense_transactions || [];
                        const dailyExpSummary = data.daily_expense_summary || [];

                        if (expBadge) {
                            expBadge.innerText = `${expList.length} Entr${expList.length === 1 ? 'y' : 'ies'}`;
                        }
                        if (expTotalDisplay) {
                            expTotalDisplay.innerHTML = `Total Expenses: <span style="color:#C53030;">₹${totalExp.toFixed(2)}</span>`;
                        }

                        // Day-by-day summary table
                        const dailySummaryContainer = document.getElementById('daily-expense-summary-container');
                        const dailySummaryTbody = document.getElementById('daily-expense-summary-tbody');
                        if (dailySummaryContainer && dailySummaryTbody) {
                            if (dailyExpSummary.length > 0) {
                                dailySummaryContainer.style.display = 'block';
                                dailySummaryTbody.innerHTML = '';
                                dailyExpSummary.forEach(day => {
                                    const tr = document.createElement('tr');
                                    const reasonsStr = day.reasons && day.reasons.length > 0 ? day.reasons.join(', ') : '-';
                                    tr.innerHTML = `
                                        <td><strong>${escapeHTML(day.formatted_date || day.date)}</strong></td>
                                        <td><span style="color: #4A5568; font-size: 12px;">${escapeHTML(day.day_name || '')}</span></td>
                                        <td style="text-align: center;"><span style="background: #EDF2F7; padding: 2px 6px; border-radius: 10px; font-size: 11px; font-weight: 600;">${day.count}</span></td>
                                        <td style="color: #4A5568; font-size: 13px;">${escapeHTML(reasonsStr)}</td>
                                        <td style="text-align: right; color: #C53030; font-weight: 600;">₹${Number(day.total_amount || 0).toFixed(2)}</td>
                                    `;
                                    dailySummaryTbody.appendChild(tr);
                                });

                                const sumDayRow = document.createElement('tr');
                                sumDayRow.style.backgroundColor = '#FFF5F5';
                                sumDayRow.style.fontWeight = 'bold';
                                sumDayRow.innerHTML = `
                                    <td colspan="4" style="text-align: right; color: #C53030;">Total Daily Expenses:</td>
                                    <td style="text-align: right; color: #C53030; font-size: 15px;">₹${totalExp.toFixed(2)}</td>
                                `;
                                dailySummaryTbody.appendChild(sumDayRow);
                            } else {
                                dailySummaryContainer.style.display = 'none';
                            }
                        }

                        // Itemized transactions table
                        const itemizedTbody = document.getElementById('itemized-expense-tbody');
                        if (itemizedTbody) {
                            itemizedTbody.innerHTML = '';
                            if (expList.length > 0) {
                                expList.forEach(exp => {
                                    const tr = document.createElement('tr');
                                    tr.innerHTML = `
                                        <td>
                                            <strong>${escapeHTML(exp.formatted_date || exp.date)}</strong>
                                            <span style="font-size: 11px; color: #718096; margin-left: 6px;">${escapeHTML(exp.time)}</span>
                                        </td>
                                        <td>
                                            <span style="font-size: 12px; background: #EDF2F7; padding: 2px 6px; border-radius: 4px; font-weight: 500;">
                                                ${escapeHTML(exp.shop_name)}
                                            </span>
                                        </td>
                                        <td style="color: #2D3748;">${escapeHTML(exp.reason)}</td>
                                        <td style="text-align: right; color: #C53030; font-weight: 600;">₹${Number(exp.amount || 0).toFixed(2)}</td>
                                    `;
                                    itemizedTbody.appendChild(tr);
                                });

                                const itemSumRow = document.createElement('tr');
                                itemSumRow.style.backgroundColor = '#FFF5F5';
                                itemSumRow.style.fontWeight = 'bold';
                                itemSumRow.innerHTML = `
                                    <td colspan="3" style="text-align: right; color: #C53030;">Total Expenses:</td>
                                    <td style="text-align: right; color: #C53030; font-size: 15px;">₹${totalExp.toFixed(2)}</td>
                                `;
                                itemizedTbody.appendChild(itemSumRow);
                            } else {
                                itemizedTbody.innerHTML = `
                                    <tr style="background-color: #F7FAFC;">
                                        <td colspan="4" style="text-align: center; color: #718096; padding: 16px;">No shop expenses recorded for this period.</td>
                                    </tr>
                                `;
                            }
                        }
                    }
                } else {
                    const errMsg = (data && data.detail) ? data.detail : (res.status === 408 ? "Server request timed out. Please try again." : `Error generating report (${res.status})`);
                    await Swal.fire("Report Error", errMsg, "error");
                }
            } catch (err) {
                console.error("Report fetch error:", err);
                await Swal.fire("Network error", "Unable to fetch report. Please check your connection and try again.", "error");
            } finally {
                isFetchingDailyReport = false;
                if (btn) {
                    btn.disabled = false;
                    btn.style.opacity = '1';
                    btn.style.cursor = 'pointer';
                    btn.innerHTML = originalBtnHtml;
                }
            }
        }

        async function exportDailyReport() {
            const shopId = document.getElementById('report-shop').value;
            const dates = getReportDates();
            if (!shopId || !dates.start || !dates.end) {
                await Swal.fire("Please select a shop and valid dates.");
                return;
            }
            window.location.href = `/api/reports/daily/export?shopkeeper_id=${shopId}&start_date=${dates.start}&end_date=${dates.end}`;
        }

        async function resetSystem() {
            const _swalRes15831 = await Swal.fire({ text: "Are you absolutely sure? This will permanently delete ALL products, shop inventories, bills, and sales history. This CANNOT be undone.", icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
            if (_swalRes15831.isConfirmed) {
                const { value: check } = await Swal.fire({ title: "Type RESET to confirm:", input: 'text', showCancelButton: true });
                if (!check) return; // User cancelled
                if (check.trim().toUpperCase() !== "RESET") {
                    await Swal.fire("Verification failed", "You didn't type RESET correctly.", "error");
                    return;
                }

                try {
                    const response = await fetch('/api/system/reset', {
                        method: 'POST'
                    });
                    const data = await response.json();
                    if (response.ok) {
                        await Swal.fire(data.detail || 'System reset successfully.');
                        location.reload();
                    } else {
                        await Swal.fire(data.detail || 'Failed to reset system.');
                    }
                } catch (err) {
                    await Swal.fire('Error resetting system.');
                }
            }
        }


        function toggleAddProductForm(shopId) {
            const el = document.getElementById(`add-product-form-${shopId}`);
            if (el) {
                el.style.display = el.style.display === 'none' ? 'flex' : 'none';
            }
            const bulkEl = document.getElementById(`bulk-upload-form-${shopId}`);
            if (bulkEl) bulkEl.style.display = 'none';
            const stockEl = document.getElementById(`bulk-stock-form-${shopId}`);
            if (stockEl) stockEl.style.display = 'none';
        }

        function toggleBulkUploadForm(shopId) {
            const el = document.getElementById(`bulk-upload-form-${shopId}`);
            if (el) {
                el.style.display = el.style.display === 'none' ? 'flex' : 'none';
            }
            const addEl = document.getElementById(`add-product-form-${shopId}`);
            if (addEl) addEl.style.display = 'none';
            const stockEl = document.getElementById(`bulk-stock-form-${shopId}`);
            if (stockEl) stockEl.style.display = 'none';
        }

        function toggleBulkStockForm(shopId) {
            const el = document.getElementById(`bulk-stock-form-${shopId}`);
            if (el) {
                el.style.display = el.style.display === 'none' ? 'flex' : 'none';
            }
            const addEl = document.getElementById(`add-product-form-${shopId}`);
            if (addEl) addEl.style.display = 'none';
            const bulkEl = document.getElementById(`bulk-upload-form-${shopId}`);
            if (bulkEl) bulkEl.style.display = 'none';
        }

        function downloadProductTemplate() {
            window.location.href = '/api/products/template';
        }

        function downloadStockTemplate(shopkeeperId) {
            window.location.href = `/api/inventory/template/${shopkeeperId}`;
        }

        async function uploadBulkStockToShop(shopkeeperId) {
            const fileInput = document.getElementById(`stock-csv-file-${shopkeeperId}`);
            if (!fileInput || fileInput.files.length === 0) {
                await Swal.fire('Please select a CSV file to upload.');
                return;
            }

            const formData = new FormData();
            formData.append('file', fileInput.files[0]);
            formData.append('shopkeeper_id', shopkeeperId);

            try {
                const response = await fetch('/api/inventory/bulk_upload', {
                    method: 'POST',
                    body: formData
                });
                const data = await response.json();
                if (response.ok) {
                    await Swal.fire(data.detail || 'Stock updated successfully!');
                    location.reload();
                } else {
                    await Swal.fire(data.detail || 'Failed to upload stock CSV.');
                }
            } catch (err) {
                await Swal.fire('Error uploading stock CSV.');
            }
        }

        async function addNewProductToShop(shopkeeperId) {
            const nameEl = document.getElementById(`new-product-name-${shopkeeperId}`);
            const priceEl = document.getElementById(`new-product-price-${shopkeeperId}`);
            const stockEl = document.getElementById(`new-product-stock-${shopkeeperId}`);
            const typeEl = document.getElementById(`new-product-type-${shopkeeperId}`);
            const unitEl = document.getElementById(`new-product-unit-${shopkeeperId}`);

            if (!nameEl || !priceEl || !stockEl) return;

            const name = nameEl.value.trim();
            const price = priceEl.value;
            const stock = stockEl.value;
            const product_type = typeEl ? typeEl.value : "solid";
            const unit = unitEl ? unitEl.value.trim() : "Pcs";

            if (!name || !price) {
                await Swal.fire('Please provide at least product name and price.');
                return;
            }

            try {
                const response = await fetch('/api/products/add', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: name,
                        price: parseFloat(price),
                        stock: parseInt(stock) || 0,
                        shopkeeper_id: parseInt(shopkeeperId),
                        product_type: product_type,
                        unit: unit
                    })
                });

                const data = await response.json();
                if (response.ok) {
                    await Swal.fire(data.detail || 'Product added successfully!');
                    location.reload();
                } else {
                    await Swal.fire(data.detail || 'Failed to add product.');
                }
            } catch (err) {
                await Swal.fire('Error adding product.');
            }
        }

        async function uploadBulkProductsToShop(shopkeeperId) {
            const fileInput = document.getElementById(`product-csv-file-${shopkeeperId}`);
            if (!fileInput || fileInput.files.length === 0) {
                await Swal.fire('Please select a CSV file to upload.');
                return;
            }

            const formData = new FormData();
            formData.append('file', fileInput.files[0]);
            formData.append('shopkeeper_id', shopkeeperId);

            try {
                const response = await fetch('/api/products/bulk_upload', {
                    method: 'POST',
                    body: formData
                });
                const data = await response.json();
                if (response.ok) {
                    await Swal.fire(data.detail || 'Products uploaded successfully!');
                    location.reload();
                } else {
                    await Swal.fire(data.detail || 'Failed to upload CSV.');
                }
            } catch (err) {
                await Swal.fire('Error uploading CSV.');
            }
        }

        function showInventory(shopId) {
            if (!shopId) return;
            try {
                localStorage.setItem('selected_admin_shop', String(shopId));
            } catch (e) {}
            document.querySelectorAll('.inventory-table-container').forEach(el => el.style.display = 'none');
            const target = document.getElementById('inventory-table-wrapper-' + shopId);
            if (target) target.style.display = 'block';

            const selector = document.getElementById('shop-selector');
            if (selector && selector.value !== String(shopId)) {
                selector.value = String(shopId);
            }

            const searchInput = document.getElementById('inventory-search-input');
            if (searchInput && searchInput.value) {
                filterInventory(searchInput.value);
            }
        }

        function filterInventory(query) {
            const q = (query || '').toLowerCase().trim();
            const clearBtn = document.getElementById('inventory-search-clear-btn');
            if (clearBtn) {
                clearBtn.style.display = q ? 'inline-block' : 'none';
            }

            document.querySelectorAll('.inventory-table-container').forEach(container => {
                const rows = container.querySelectorAll('tbody tr:not(.inventory-no-results-row)');
                let visibleCount = 0;
                let totalItems = 0;

                rows.forEach(row => {
                    const nameCell = row.querySelector('.product-name-cell');
                    if (!nameCell) return;
                    totalItems++;
                    const name = (nameCell.textContent || '').toLowerCase();
                    if (!q || name.includes(q)) {
                        row.style.display = '';
                        visibleCount++;
                    } else {
                        row.style.display = 'none';
                    }
                });

                let noResultsRow = container.querySelector('.inventory-no-results-row');
                if (totalItems > 0) {
                    if (visibleCount === 0 && q) {
                        if (!noResultsRow) {
                            const tbody = container.querySelector('tbody');
                            noResultsRow = document.createElement('tr');
                            noResultsRow.className = 'inventory-no-results-row';
                            tbody.appendChild(noResultsRow);
                        }
                        noResultsRow.innerHTML = `<td colspan="7" style="text-align: center; color: #718096; padding: 20px; font-size: 13px;">No products match "<strong>${escapeHTML(q)}</strong>"</td>`;
                        noResultsRow.style.display = '';
                    } else if (noResultsRow) {
                        noResultsRow.style.display = 'none';
                    }
                }
            });
        }

        function clearInventorySearch() {
            const input = document.getElementById('inventory-search-input');
            if (input) {
                input.value = '';
                filterInventory('');
                input.focus();
            }
        }

        async function updateStock(shopkeeperId, productId) {
            const inputEl = document.getElementById(`stock-${shopkeeperId}-${productId}`);
            const stockValue = inputEl ? inputEl.value : 0;
            try {
                const response = await fetch('/api/inventory/update', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: productId, stock: parseInt(stockValue), shopkeeper_id: shopkeeperId })
                });
                if (response.ok) {
                    const row = document.getElementById(`inventory-row-${shopkeeperId}-${productId}`);
                    if (row) {
                        const stockSpan = row.querySelector('.product-stock-cell span');
                        if (stockSpan) {
                            const parsedStock = parseInt(stockValue) || 0;
                            stockSpan.textContent = parsedStock;
                            stockSpan.style.color = parsedStock < 10 ? 'var(--destructive)' : '';
                            stockSpan.style.fontWeight = parsedStock < 10 ? 'bold' : 'normal';
                        }
                    }
                    await Swal.fire({
                        icon: 'success',
                        title: 'Stock updated successfully!',
                        timer: 1500,
                        showConfirmButton: false
                    });
                } else {
                    const data = await response.json().catch(() => ({}));
                    await Swal.fire(data.detail || 'Failed to update stock.');
                }
            } catch (err) {
                await Swal.fire('Error updating stock.');
            }
        }

        async function deleteProduct(productId, productName) {
            const _swalRes23946 = await Swal.fire({ text: `Are you sure you want to delete product '${productName}'? This will soft-delete it so historical receipts and analytics are preserved, but it will be hidden from the active catalog and POS.`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
            if (_swalRes23946.isConfirmed) {
                try {
                    const response = await fetch('/api/products/delete', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: productId })
                    });
                    const data = await response.json();
                    if (response.ok) {
                        await Swal.fire(data.detail || 'Product deleted successfully!');
                        location.reload();
                    } else {
                        await Swal.fire(data.detail || 'Failed to delete product.');
                    }
                } catch (err) {
                    await Swal.fire('Error deleting product.');
                }
            }
        }

        async function uploadDirectPhoto(input, productId) {
            const file = input.files[0];
            if (!file) return;

            const formData = new FormData();
            formData.append('file', file);

            try {
                const response = await fetch('/api/products/' + productId + '/image', {
                    method: 'POST',
                    body: formData
                });
                const data = await response.json();
                if (response.ok) {
                    await Swal.fire(data.detail || 'Photo updated successfully!');
                    location.reload();
                } else {
                    await Swal.fire(data.detail || 'Failed to update photo.');
                }
            } catch (err) {
                await Swal.fire('Error uploading photo.');
            }
            input.value = '';
        }

        async function addUser() {
            const username = document.getElementById('new-username').value.trim();
            const password = document.getElementById('new-password').value;
            const role = document.getElementById('new-role').value;

            if (!username || !password) {
                await Swal.fire('Please provide username and password.');
                return;
            }

            try {
                const response = await fetch('/api/users/add', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password, role })
                });

                const data = await response.json();
                if (response.ok) {
                    await Swal.fire(data.detail || 'User added successfully!');
                    location.reload();
                } else {
                    await Swal.fire(data.detail || 'Failed to add user.');
                }
            } catch (err) {
                await Swal.fire('Error adding user.');
            }
        }

        async function resetPassword(userId, username) {
            const { value: newPwd } = await Swal.fire({ title: `Enter new password for ${username}:`, input: 'text', showCancelButton: true });
            if (!newPwd) return;

            try {
                const response = await fetch('/api/users/update_password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: userId, new_password: newPwd })
                });
                const data = await response.json();
                if (response.ok) {
                    await Swal.fire(data.detail || 'Password updated successfully!');
                } else {
                    await Swal.fire(data.detail || 'Failed to update password.');
                }
            } catch (err) {
                await Swal.fire('Error updating password.');
            }
        }

        function hideAddUserForm() {
            document.getElementById('add-user-form').style.display = 'none';
            document.getElementById('new-username').value = '';
            document.getElementById('new-role').value = 'Shopkeeper';
            document.getElementById('new-password').value = '';
            document.getElementById('new-password').placeholder = "";
            const saveBtn = document.getElementById('save-user-btn');
            saveBtn.onclick = addUser;
            saveBtn.innerText = "Save";
        }

        function showEditUser(id, username, role) {
            document.getElementById('add-user-form').style.display = 'flex';
            document.getElementById('new-username').value = username;
            document.getElementById('new-role').value = role;
            document.getElementById('new-password').placeholder = "(Unchanged)";
            document.getElementById('new-password').value = "";

            const saveBtn = document.getElementById('save-user-btn');
            saveBtn.onclick = function () { editUser(id); };
            saveBtn.innerText = "Update";
        }

        async function editUser(userId) {
            const username = document.getElementById('new-username').value.trim();
            const role = document.getElementById('new-role').value;

            try {
                const response = await fetch('/api/users/edit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: userId, username, role })
                });
                const data = await response.json();
                if (response.ok) {
                    await Swal.fire('User updated successfully!');
                    location.reload();
                } else {
                    await Swal.fire(data.detail || 'Failed to update user.');
                }
            } catch (err) {
                await Swal.fire('Error updating user.');
            }
        }

        async function deleteUser(userId, username) {
            const _swalRes29872 = await Swal.fire({ text: `Are you sure you want to permanently DELETE user '${username}'?`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
            if (_swalRes29872.isConfirmed) {
                try {
                    const response = await fetch('/api/users/delete', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ user_id: userId })
                    });
                    const data = await response.json();
                    if (response.ok) {
                        await Swal.fire('User deleted successfully!');
                        location.reload();
                    } else {
                        await Swal.fire(data.detail || 'Failed to delete user.');
                    }
                } catch (err) {
                    await Swal.fire('Error deleting user.');
                }
            }
        }

        async function viewShopAnalytics(shopId) {
            try {
                const response = await fetch(`/api/analytics/shop/${shopId}`);
                const data = await response.json();
                if (response.ok) {
                    document.getElementById('analytics-shop-name').innerText = `${data.shop_name} - Analytics`;
                    document.getElementById('analytics-total-sales').innerText = `${data.total_sales} Bills`;
                    document.getElementById('analytics-total-revenue').innerText = `₹${data.total_revenue.toFixed(2)}`;

                    const tbody = document.getElementById('analytics-breakdown-body');
                    tbody.innerHTML = '';
                    if (data.breakdown.length === 0) {
                        tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: #718096;">No sales data available.</td></tr>';
                    } else {
                        data.breakdown.forEach(item => {
                            tbody.innerHTML += `
                                <tr>
                                    <td>${escapeHTML(item.product_name)}</td>
                                    <td style="text-align: center;">${item.qty}</td>
                                    <td style="text-align: right;">₹${item.revenue.toFixed(2)}</td>
                                </tr>
                            `;
                        });
                    }

                    document.getElementById('analytics-modal').style.display = 'flex';
                } else {
                    await Swal.fire(data.detail || 'Failed to fetch analytics.');
                }
            } catch (err) {
                await Swal.fire('Error fetching analytics.');
            }
        }

        async function viewShopAnalyticsToday(shopId) {
            try {
                const response = await fetch(`/api/analytics/shop/${shopId}/today`);
                const data = await response.json();
                if (response.ok) {
                    document.getElementById('analytics-shop-name').innerText = `${data.shop_name} - Analytics`;
                    document.getElementById('analytics-total-sales').innerText = `${data.total_sales} Bills`;
                    document.getElementById('analytics-total-revenue').innerText = `₹${data.total_revenue.toFixed(2)}`;

                    const tbody = document.getElementById('analytics-breakdown-body');
                    tbody.innerHTML = '';
                    if (data.breakdown.length === 0) {
                        tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: #718096;">No sales data available today.</td></tr>';
                    } else {
                        data.breakdown.forEach(item => {
                            tbody.innerHTML += `
                                <tr>
                                    <td>${escapeHTML(item.product_name)}</td>
                                    <td style="text-align: center;">${item.qty}</td>
                                    <td style="text-align: right;">₹${item.revenue.toFixed(2)}</td>
                                </tr>
                            `;
                        });
                    }

                    document.getElementById('analytics-modal').style.display = 'flex';
                } else {
                    await Swal.fire(data.detail || 'Failed to fetch analytics.');
                }
            } catch (err) {
                await Swal.fire('Error fetching analytics.');
            }
        }

        async function hardDeleteUser(userId, username) {
            const _swalRes1 = await Swal.fire({ text: `DANGER: Are you absolutely sure you want to PERMANENTLY delete the archived account '${username}'? This will erase all their products, bills, and history. This CANNOT be undone.`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
            if (!_swalRes1.isConfirmed) return;

            const _swalRes2 = await Swal.fire({ text: `FINAL WARNING: Have you exported necessary reports? Press OK to proceed with wiping all data for '${username}'.`, icon: 'warning', showCancelButton: true, confirmButtonColor: 'var(--primary)', cancelButtonColor: '#C53030' });
            if (!_swalRes2.isConfirmed) return;

            try {
                const response = await fetch('/api/users/hard_delete', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: userId })
                });
                const data = await response.json();
                if (response.ok) {
                    await Swal.fire("Account and history permanently deleted.");
                    location.reload();
                } else {
                    await Swal.fire(data.detail || 'Failed to permanently delete user.');
                }
            } catch (err) {
                await Swal.fire('Network error during permanent deletion.');
        }
    }

function handleEditProductClick(btn) {
    if (!btn) return;
    const d = btn.dataset;
    openEditProductModal(d.productId, d.productName, d.stock, d.shopkeeperId, d.price, d.rateQty);
}

function handleDeleteProductClick(btn) {
    if (!btn) return;
    const d = btn.dataset;
    deleteProduct(d.productId, d.productName);
}

function openEditProductModal(id, currentName, currentStock, shopkeeperId, currentPrice, currentRateQty) {
    document.getElementById("edit-product-id").value = id;
    document.getElementById("edit-product-name").value = currentName;
    document.getElementById("edit-product-price").value = currentPrice || "";
    document.getElementById("edit-product-rate-qty").value = currentRateQty || "";
    document.getElementById("edit-product-stock").value = currentStock;
    document.getElementById("edit-shopkeeper-id").value = shopkeeperId;
    document.getElementById("edit-product-image").value = "";
    document.getElementById("edit-product-modal").style.display = "flex";
}

function closeEditProductModal() {
    document.getElementById("edit-product-modal").style.display = "none";
}

async function submitEditProduct() {
    const id = document.getElementById("edit-product-id").value;
    const name = document.getElementById("edit-product-name").value.trim();
    const price = document.getElementById("edit-product-price").value;
    const rateQty = document.getElementById("edit-product-rate-qty").value;
    const stock = document.getElementById("edit-product-stock").value || 0;
    const shopkeeperId = document.getElementById("edit-shopkeeper-id").value;
    const fileInput = document.getElementById("edit-product-image");
    
    if (!name) {
        await Swal.fire("Product name cannot be empty.");
        return;
    }
    
    const formData = new FormData();
    formData.append("name", name);
    if (price) formData.append("price", parseFloat(price));
    if (rateQty) formData.append("rate_qty", parseFloat(rateQty));
    formData.append("stock", stock);
    formData.append("shopkeeper_id", shopkeeperId);
    if (fileInput.files[0]) {
        formData.append("file", fileInput.files[0]);
    }
    
    try {
        const response = await fetch(`/api/products/${id}/edit`, {
            method: "POST",
            body: formData
        });
        const data = await response.json();
        
        if (response.ok) {
            closeEditProductModal();

            // In-place DOM update without destroying/reloading catalog view
            const row = document.getElementById(`inventory-row-${shopkeeperId}-${id}`);
            if (row) {
                const nameCell = row.querySelector('.product-name-cell');
                if (nameCell) nameCell.textContent = name;

                const priceCell = row.querySelector('.product-price-cell');
                if (priceCell && price) priceCell.textContent = parseFloat(price).toFixed(2);

                const stockSpan = row.querySelector('.product-stock-cell span');
                if (stockSpan) {
                    const parsedStock = parseInt(stock) || 0;
                    stockSpan.textContent = parsedStock;
                    if (parsedStock < 10) {
                        stockSpan.style.color = 'var(--destructive)';
                        stockSpan.style.fontWeight = 'bold';
                    } else {
                        stockSpan.style.color = '';
                        stockSpan.style.fontWeight = 'normal';
                    }
                }

                const editBtn = row.querySelector('.btn-edit-product');
                if (editBtn) {
                    editBtn.dataset.productId = id;
                    editBtn.dataset.productName = name;
                    editBtn.dataset.stock = stock;
                    editBtn.dataset.shopkeeperId = shopkeeperId;
                    if (price !== undefined) editBtn.dataset.price = price;
                    if (rateQty !== undefined) editBtn.dataset.rateQty = rateQty || '';
                }

                if (data.image_filename) {
                    const img = row.querySelector('.product-img-cell img');
                    if (img) img.src = '/photos/' + data.image_filename;
                }

                // Re-evaluate search filter if active
                const searchInput = document.getElementById('inventory-search-input');
                if (searchInput && searchInput.value) {
                    filterInventory(searchInput.value);
                }
            }

            await Swal.fire({
                icon: 'success',
                title: data.detail || 'Product updated successfully!',
                timer: 1500,
                showConfirmButton: false
            });
        } else {
            await Swal.fire(data.detail || "Failed to update product.");
        }
    } catch (err) {
        await Swal.fire("Error updating product.");
    }
}

function toggleMobileMenu() {
    const controls = document.querySelector(".header-controls");
    const overlay = document.getElementById("mobile-menu-overlay");
    if (controls) controls.classList.toggle("active");
    if (overlay) overlay.classList.toggle("active");
}

function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.add('active');
    }
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('active');
    }
}

let currentExpenseShopId = null;
let currentExpenseShopName = null;

async function viewShopExpensesToday(shopId, shopName) {
    currentExpenseShopId = shopId;
    currentExpenseShopName = shopName;
    document.getElementById('expense-shop-name').innerText = shopName;
    const container = document.getElementById('expense-list-container');
    container.innerHTML = '<div style="text-align: center; padding: 20px; color: #718096;">Loading...</div>';
    
    openModal('shop-expenses-modal');
    
    try {
        const res = await fetch(`/api/admin/expenses/today/${shopId}`);
        const data = await res.json();
        
        if (res.ok) {
            if (data.length === 0) {
                container.innerHTML = '<div style="text-align: center; padding: 20px; color: #718096;">No expenses found for today.</div>';
                return;
            }
            
            let html = '<ul style="list-style: none; padding: 0;">';
            let total = 0;
            data.forEach(exp => {
                total += exp.amount;
                html += `
                    <li style="padding: 10px 0; border-bottom: 1px solid #EDF2F7; display: flex; justify-content: space-between;">
                        <div style="display: flex; flex-direction: column;">
                            <span style="font-weight: bold; color: #2D3748;">${escapeHTML(exp.reason)}</span>
                            <span style="font-size: 11px; color: #A0AEC0;">${exp.timestamp}</span>
                        </div>
                        <span style="color: #E53E3E; font-weight: 600;">₹${exp.amount.toFixed(2)}</span>
                    </li>
                `;
            });
            html += `</ul>
                <div style="margin-top: 16px; padding-top: 12px; border-top: 2px dashed #E2E8F0; text-align: right; font-size: 16px;">
                    <strong>Total: <span style="color: #E53E3E;">₹${total.toFixed(2)}</span></strong>
                </div>
            `;
            container.innerHTML = html;
        } else {
            container.innerHTML = `<div style="text-align: center; padding: 20px; color: #E53E3E;">Failed to load expenses.</div>`;
        }
    } catch (err) {
        container.innerHTML = `<div style="text-align: center; padding: 20px; color: #E53E3E;">Network error while fetching.</div>`;
    }
}

function quickViewExpenseReport(shopId, mode = 'today') {
    const shopSelect = document.getElementById('report-shop');
    if (shopSelect) {
        shopSelect.value = shopId || 'all';
    }
    setReportMode(mode);
    const reportSection = document.getElementById('report-shop');
    if (reportSection) {
        reportSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    fetchDailyReport();
}

function openReportForShopFromModal() {
    closeModal('shop-expenses-modal');
    quickViewExpenseReport(currentExpenseShopId || 'all', 'today');
}

// Close modals when clicking outside or pressing ESC
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        const activeModals = document.querySelectorAll('.modal-overlay');
        activeModals.forEach(m => {
            if (m.style.display === 'flex' || m.classList.contains('active')) {
                closeModal(m.id);
                m.classList.remove('active');
            }
        });
        
        // Handle specific modals that might not use standard open/close
        const editModal = document.getElementById('edit-product-modal');
        if (editModal && editModal.style.display === 'flex') {
            closeEditProductModal();
        }
        
        const shopSelector = document.getElementById('shop-selector-modal');
        if (shopSelector && shopSelector.classList.contains('active')) {
            shopSelector.classList.remove('active');
        }
    }
});

document.addEventListener('click', function(e) {
    if (e.target.classList.contains('modal-overlay')) {
        closeModal(e.target.id);
        e.target.classList.remove('active');
    }
    
    // For edit product modal which uses inline styles sometimes instead of classes
    const editModal = document.getElementById('edit-product-modal');
    if (editModal && e.target === editModal) {
        closeEditProductModal();
    }
});