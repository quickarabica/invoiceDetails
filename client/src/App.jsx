import { useEffect, useMemo, useState } from 'react'
import './App.css'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

const CURRENCIES = [
  { code: 'USD', label: 'USD $' },
  { code: 'EUR', label: 'EUR €' },
  { code: 'GBP', label: 'GBP £' },
  { code: 'JPY', label: 'JPY ¥' },
  { code: 'INR', label: 'INR ₹' },            
]

const formatMoney = (value, currency = 'USD') =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(typeof value === 'number' ? value : Number(value || 0))

const todayISO = () => new Date().toISOString().slice(0, 10)
const plusDaysISO = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)

function Pill({ label, tone = 'neutral' }) {
  return <span className={`pill pill-${tone}`}>{label}</span>
}

function Modal({ open, onClose, title, children }) {
  if (!open) return null
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function App() {
  const [invoices, setInvoices] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [details, setDetails] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [token, setToken] = useState(() => localStorage.getItem('token') || '')
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark')
  const [loginForm, setLoginForm] = useState({ username: '', password: '' })

  const [createForm, setCreateForm] = useState({
    customerName: '',
    issueDate: todayISO(),
    dueDate: plusDaysISO(7),
    currency: 'USD',
    taxRate: 0,
    lines: [{ description: '', quantity: 1, unitPrice: 0 }],
  })

  const selectedInvoice = useMemo(
    () => details?.invoice || invoices.find((inv) => inv._id === selectedId),
    [details, invoices, selectedId],
  )

  const createTotals = useMemo(() => {
    const subtotal = createForm.lines.reduce(
      (acc, line) => acc + Number(line.quantity || 0) * Number(line.unitPrice || 0),
      0,
    )
    const taxAmount = subtotal * (Number(createForm.taxRate || 0) / 100)
    const total = subtotal + taxAmount
    return { subtotal, taxAmount, total, amountPaid: 0, balanceDue: total }
  }, [createForm.lines, createForm.taxRate])

  useEffect(() => {
    if (token) {
      refreshInvoices()
    } else {
      setInvoices([])
      setSelectedId(null)
      setDetails(null)
    }
  }, [token])

  useEffect(() => {
    if (token && selectedId) {
      refreshInvoice(selectedId)
    }
  }, [selectedId, token])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('theme', theme)
  }, [theme])

  async function fetchJson(url, options = {}) {
    const headers = {
      ...(options.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }

    const res = await fetch(url, { ...options, headers })
    const payload = await res.json().catch(() => ({}))

    if (res.status === 401) {
      setToken('')
      localStorage.removeItem('token')
      throw new Error('Unauthorized. Please login again.')
    }

    if (!res.ok) {
      throw new Error(payload.error || payload.message || 'Request failed')
    }
    return payload
  }

  async function refreshInvoices() {
    setLoading(true)
    setError('')
    try {
      const data = await fetchJson(`${API_BASE}/invoices?includeArchived=true`)
      setInvoices(data.data || [])
      if (!selectedId && data.data?.length) {
        setSelectedId(data.data[0]._id)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleLogin(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await fetchJson(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginForm.username,
          password: loginForm.password,
        }),
      })

      if (!data.token) {
        throw new Error('No token returned')
      }

      localStorage.setItem('token', data.token)
      setToken(data.token)
      setLoginForm({ username: '', password: '' })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function handleLogout() {
    localStorage.removeItem('token')
    setToken('')
    setSelectedId(null)
    setDetails(null)
    setInvoices([])
  }

  async function refreshInvoice(id) {
    setLoading(true)
    setError('')
    try {
      const data = await fetchJson(`${API_BASE}/invoices/${id}`)
      setDetails(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function updateCreateField(field, value) {
    setCreateForm((prev) => ({ ...prev, [field]: value }))
  }

  function updateLine(index, field, value) {
    setCreateForm((prev) => {
      const nextLines = [...prev.lines]
      nextLines[index] = { ...nextLines[index], [field]: value }
      return { ...prev, lines: nextLines }
    })
  }

  function addLine() {
    setCreateForm((prev) => ({
      ...prev,
      lines: [...prev.lines, { description: '', quantity: 1, unitPrice: 0 }],
    }))
  }

  function removeLine(index) {
    setCreateForm((prev) => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }))
  }

  async function handleCreateInvoice(event) {
    event.preventDefault()
    setError('')

    if (!createForm.customerName) {
      setError('Customer name is required')
      return
    }

    const lines = createForm.lines
      .map((line) => ({
        description: line.description.trim(),
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
      }))
      .filter((line) => line.description)

    if (!lines.length) {
      setError('Add at least one line item')
      return
    }

    if (lines.some((line) => line.quantity < 0 || line.unitPrice < 0)) {
      setError('Quantity and unit price must be non-negative')
      return
    }

    if (!token) {
      setError('Please login first')
      return
    }

    try {
      const payload = {
        customerName: createForm.customerName,
        issueDate: new Date(createForm.issueDate).toISOString(),
        dueDate: new Date(createForm.dueDate).toISOString(),
        currency: createForm.currency,
        taxRate: Number(createForm.taxRate || 0),
        lines,
      }
      const created = await fetchJson(`${API_BASE}/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      await refreshInvoices()
      setSelectedId(created.invoice._id)
      setDetails({
        invoice: created.invoice,
        lines: created.lines,
        payments: [],
        totals: {
          subtotal: created.invoice.subtotal,
          taxRate: created.invoice.taxRate,
          taxAmount: created.invoice.taxAmount,
          total: created.invoice.total,
          amountPaid: created.invoice.amountPaid,
          balanceDue: created.invoice.balanceDue,
        },
      })

      setCreateForm({
        customerName: '',
        issueDate: todayISO(),
        dueDate: plusDaysISO(7),
        currency: createForm.currency,
        taxRate: createForm.taxRate,
        lines: [{ description: '', quantity: 1, unitPrice: 0 }],
      })
    } catch (err) {
      setError(err.message)
    }
  }

  async function handlePayment(event) {
    event.preventDefault()
    const amount = Number(paymentAmount)
    if (!selectedId) return
    if (!token) {
      setError('Please login first')
      return
    }
    if (!amount || amount <= 0) {
      setError('Enter a payment greater than 0')
      return
    }

    try {
      await fetchJson(`${API_BASE}/invoices/${selectedId}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      })
      setPaymentAmount('')
      setShowPaymentModal(false)
      await Promise.all([refreshInvoice(selectedId), refreshInvoices()])
    } catch (err) {
      setError(err.message)
    }
  }

  async function toggleArchive(nextArchived) {
    if (!selectedId) return
    if (!token) {
      setError('Please login first')
      return
    }
    try {
      await fetchJson(`${API_BASE}/invoices/${nextArchived ? 'archive' : 'restore'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId: selectedId }),
      })
      await Promise.all([refreshInvoice(selectedId), refreshInvoices()])
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDownloadPdf() {
    if (!selectedId) return
    if (!token) {
      setError('Please login first')
      return
    }

    try {
      const res = await fetch(`${API_BASE}/invoices/${selectedId}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (!res.ok) {
        throw new Error('Failed to generate PDF')
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${selectedInvoice?.invoiceNumber || 'invoice'}.pdf`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err.message)
    }
  }

  const lines = details?.lines || []
  const payments = details?.payments || []
  const totals = details?.totals
  const currency = selectedInvoice?.currency || 'USD'

  return (
    <div className="page">
      <nav className="top-nav">
        <div className="nav-left">
          <span className="brand">Invoice Console</span>
        </div>
        <div className="nav-links">
          {!token && <a href="#auth">Login</a>}
          <a href="#create">Create</a>
          <a href="#list">Invoices</a>
          <a href="#detail">Detail</a>
        </div>
        <div className="nav-actions">
          <span className={`pill ${token ? 'pill-success' : 'pill-muted'}`}>
            {token ? 'Authenticated' : 'Guest'}
          </span>
          <button
            className="ghost ghost-small"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
          <button className="ghost ghost-small" onClick={refreshInvoices} disabled={!token}>
            Refresh
          </button>
          {token && (
            <button className="ghost ghost-small" onClick={handleLogout}>
              Logout
            </button>
          )}
        </div>
      </nav>

      <header className="hero">
        <div>
          <h1>Track Finances</h1>
         
        </div>
      </header>

      {!token && (
        <section id="auth" className="panel auth-panel">
          <div className="panel-head">
            <h2>Admin Login</h2>
          </div>
          <form className="auth-form" onSubmit={handleLogin}>
            <label>
              Username
              <input
                value={loginForm.username}
                onChange={(e) => setLoginForm((prev) => ({ ...prev, username: e.target.value }))}
                placeholder="ADMIN_USER"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={loginForm.password}
                onChange={(e) => setLoginForm((prev) => ({ ...prev, password: e.target.value }))}
                placeholder="ADMIN_PASSWORD"
                required
              />
            </label>
            <button type="submit" className="primary" disabled={loading}>
              {loading ? 'Logging in…' : 'Login'}
            </button>
          </form>
        </section>
      )}

      {error && <div className="banner error">{error}</div>}
      {loading && <div className="banner muted">Loading…</div>}

      {!token && <div className="banner warn">Login to load invoices and perform actions.</div>}

      <section id="create" className="panel create-panel" aria-disabled={!token}>
        <div className="panel-head">
          <h2>{selectedInvoice ? `Create Invoice: #${selectedInvoice.invoiceNumber}` : 'Create Invoice'}</h2>
        </div>
        <form className="create-form" onSubmit={handleCreateInvoice}>
          <div className="create-grid">
          <label>
              Customer Name
              <input
                value={createForm.customerName}
                onChange={(e) => updateCreateField('customerName', e.target.value)}
                placeholder="Name"
                required
              />
            </label>
            <label>
              Issue Date
              <input
                type="date"
                value={createForm.issueDate}
                onChange={(e) => updateCreateField('issueDate', e.target.value)}
                required
              />
            </label>
            <label>
              Due Date
              <input
                type="date"
                value={createForm.dueDate}
                onChange={(e) => updateCreateField('dueDate', e.target.value)}
                required
              />
            </label>
            <label>
              Currency
              <select
                value={createForm.currency}
                onChange={(e) => updateCreateField('currency', e.target.value)}
              >
                {CURRENCIES.map((currency) => (
                  <option key={currency.code} value={currency.code}>
                    {currency.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tax Rate (%)
              <input
                type="number"
                min="0"
                step="0.01"
                value={createForm.taxRate}
                onChange={(e) => updateCreateField('taxRate', e.target.value)}
              />
            </label>
          </div>

          <div className="section">
            <div className="section-head">
              <h4>Line Items</h4>
              <button type="button" className="ghost" onClick={addLine}>
                Add Line
              </button>
            </div>
            <div className="table editable">
              <div className="table-row head">
                <span>Description</span>
                <span className="num">Qty</span>
                <span className="num">Unit Price</span>
                <span className="num">Line Total</span>
                <span className="num">Actions</span>
              </div>
              {createForm.lines.map((line, idx) => {
                const lineTotal = Number(line.quantity || 0) * Number(line.unitPrice || 0)
                return (
                  <div key={idx} className="table-row">
                    <input
                      value={line.description}
                      onChange={(e) => updateLine(idx, 'description', e.target.value)}
                      placeholder="Service"
                    />
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(idx, 'unitPrice', e.target.value)}
                    />
                    <span className="num">{formatMoney(lineTotal, createForm.currency)}</span>
                    <button
                      type="button"
                      className="ghost danger"
                      onClick={() => removeLine(idx)}
                      disabled={createForm.lines.length === 1}
                    >
                      Remove
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="grid totals">
            <div className="stat">
              <p className="meta">Subtotal</p>
              <h4>{formatMoney(createTotals.subtotal, createForm.currency)}</h4>
            </div>
            <div className="stat">
              <p className="meta">Tax ({Number(createForm.taxRate || 0)}%)</p>
              <h4>{formatMoney(createTotals.taxAmount, createForm.currency)}</h4>
            </div>
            <div className="stat">
              <p className="meta">Total</p>
              <h4>{formatMoney(createTotals.total, createForm.currency)}</h4>
            </div>
            <div className="stat">
              <p className="meta">Balance Due</p>
              <h4>{formatMoney(createTotals.balanceDue, createForm.currency)}</h4>
            </div>
          </div>

          <div className="create-actions">
            <button type="submit" className="primary">
              Create Invoice
            </button>
          </div>
        </form>
      </section>

      <div className="layout" id="list">
        <aside className="panel list-panel">
          <div className="panel-head">
            <h2>All Invoices</h2>
            <span className="meta">{invoices.length || '0'} records</span>
          </div>
          <div className="invoice-list">
            {invoices.map((inv) => {
              const isActive = inv._id === selectedId
              const statusTone = inv.status === 'PAID' ? 'success' : inv.isOverdue ? 'warn' : 'neutral'
              const dueLabel = inv.isOverdue
                ? `Overdue by ${inv.daysOverdue || 0} days`
                : `Due ${new Date(inv.dueDate).toLocaleDateString()}`
              return (
                <button
                  key={inv._id}
                  className={`invoice-item ${isActive ? 'active' : ''}`}
                  onClick={() => setSelectedId(inv._id)}
                >
                  <div className="row-top">
                    <div>
                      <p className="mono">{inv.invoiceNumber}</p>
                      <p className="sub">{inv.customerName}</p>
                    </div>
                    <div className="pills">
                      <Pill label={inv.currency} tone="soft" />
                      <Pill label={inv.status} tone={statusTone} />
                      {inv.isArchived && <Pill label="Archived" tone="muted" />}
                    </div>
                  </div>
                  <div className="row-bottom">
                    <span className="meta">{dueLabel}</span>
                    <span className="money">{formatMoney(inv.balanceDue, inv.currency)}</span>
                  </div>
                </button>
              )
            })}
            {invoices.length === 0 && <p className="empty">No invoices yet. Seed data first.</p>}
          </div>
        </aside>

        <section className="panel detail-panel" id="detail">
          {selectedInvoice && details ? (
            <div className="detail">
              <div className="detail-head">
                <div>
                  <p className="mono">{selectedInvoice.invoiceNumber}</p>
                  <h3>{selectedInvoice.customerName}</h3>
                  <p className="meta">
                    Issue {new Date(selectedInvoice.issueDate).toLocaleDateString()} • Due{' '}
                    {new Date(selectedInvoice.dueDate).toLocaleDateString()}
                  </p>
                </div>
                <div className="detail-actions">
                  <Pill label={currency} tone="soft" />
                  {selectedInvoice.isOverdue && (
                    <Pill label={`Overdue ${selectedInvoice.daysOverdue || 0}d`} tone="warn" />
                  )}
                  <Pill
                    label={selectedInvoice.status}
                    tone={selectedInvoice.status === 'PAID' ? 'success' : selectedInvoice.isOverdue ? 'warn' : 'neutral'}
                  />
                  {selectedInvoice.isArchived && <Pill label="Archived" tone="muted" />}
                  <button className="ghost" onClick={handleDownloadPdf}>
                    Download PDF
                  </button>
                  <button
                    className="ghost"
                    onClick={() => toggleArchive(!selectedInvoice.isArchived)}
                  >
                    {selectedInvoice.isArchived ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </div>

              

              <div className="section">
                <div className="section-head">
                  <h4>Line Items</h4>
                  <span className="meta">{lines.length} items</span>
                </div>
                <div className="table">
                  <div className="table-row head">
                    <span>Description</span>
                    <span className="num">Qty</span>
                    <span className="num">Rate</span>
                    <span className="num">Line Total</span>
                  </div>
                  {lines.map((line) => (
                    <div key={line._id} className="table-row">
                      <span>{line.description}</span>
                      <span className="num">{line.quantity}</span>
                      <span className="num">{formatMoney(line.unitPrice, currency)}</span>
                      <span className="num">{formatMoney(line.lineTotal, currency)}</span>
                    </div>
                  ))}
                  {lines.length === 0 && <div className="table-row empty">No line items</div>}
                </div>
              </div>
              <div className="grid totals">
                <div className="stat">
                  <p className="meta">Subtotal</p>
                  <h4>{formatMoney(totals?.subtotal, currency)}</h4>
                </div>
                <div className="stat">
                  <p className="meta">Tax ({totals?.taxRate || 0}%)</p>
                  <h4>{formatMoney(totals?.taxAmount, currency)}</h4>
                </div>
                <div className="stat">
                  <p className="meta">Total</p>
                  <h4>{formatMoney(totals?.total, currency)}</h4>
                </div>
                <div className="stat">
                  <p className="meta">Paid</p>
                  <h4>{formatMoney(totals?.amountPaid, currency)}</h4>
                </div>
                <div className="stat">
                  <p className="meta">Balance Due</p>
                  <h4 className={totals?.balanceDue === 0 ? 'success' : ''}>
                    {formatMoney(totals?.balanceDue, currency)}
                  </h4>
                </div>
              </div>  
              <div className="section payments">
                <div className="section-head">
                  <h4>Payments</h4>
                  <span className="meta">{payments.length} applied</span>
                </div>
                <div className="payment-list">
                  {payments.map((pmt) => (
                    <div key={pmt._id} className="payment-row">
                      <div>
                        <p className="money">{formatMoney(pmt.amount, currency)}</p>
                        <p className="meta">{new Date(pmt.paymentDate).toLocaleDateString()}</p>
                      </div>
                      <span className="meta">TXN {pmt._id.slice(-6)}</span>
                    </div>
                  ))}
                  {payments.length === 0 && <p className="empty">No payments yet.</p>}
                </div>

                {!selectedInvoice.isArchived && (
                  <button className="primary" onClick={() => setShowPaymentModal(true)}>
                    Add Payment
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="empty">Select an invoice to view details.</div>
          )}
        </section>
      </div>

      <Modal open={showPaymentModal} onClose={() => setShowPaymentModal(false)} title="Add Payment">
        <form className="payment-form" onSubmit={handlePayment}>
          <label>
            Amount
            <input
              type="number"
              step="0.01"
              min="0"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              placeholder="e.g. 250"
              required
            />
          </label>
          <div className="modal-actions">
            <button type="button" className="ghost" onClick={() => setShowPaymentModal(false)}>
              Cancel
            </button>
            <button type="submit" className="primary">
              Apply Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default App
