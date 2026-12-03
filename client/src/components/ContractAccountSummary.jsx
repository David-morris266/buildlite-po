import React from 'react';
import { formatExactDisplayMoney } from './poDrawerHelpers';

/**
 * PO-001 Slice 7A — one contractual subcontract account: its governing and joined orders and the
 * ordered value on each canonical cost code, read from the server's persisted membership and frozen
 * approved order lines (package.contractAccount). Nothing is recomputed here. A single-order,
 * single-code account stays a one-line statement so ordinary packages gain no extra clutter.
 */
const codeLabel = code => (code.description ? `${code.costCode} — ${code.description}` : code.costCode);

export default function ContractAccountSummary({ account }) {
  if (!account) return null;
  const orders = account.orders || [];
  const codes = account.costCodes || [];
  const governing = orders.find(order => order.role === 'governing');
  if (orders.length <= 1 && codes.length <= 1) {
    return <section className="po-module-card po-contract-account" aria-label="Subcontract account">
      <h2 className="po-matrix-section__title">Subcontract account</h2>
      <p>Governed by {account.governingPoNumber || governing?.poNumber}{codes[0] ? ` · ${codeLabel(codes[0])}` : ''} · {formatExactDisplayMoney(account.orderedValue)} ordered{account.accountState && account.accountState !== 'open' ? ` · account ${account.accountState}` : ''}</p>
    </section>;
  }
  return <section className="po-module-card po-contract-account" aria-label="Subcontract account">
    <h2 className="po-matrix-section__title">Subcontract account</h2>
    <p className="po-package-overview__hint">One subcontract account governed by {account.governingPoNumber || governing?.poNumber}, spanning {codes.length} cost code{codes.length === 1 ? '' : 's'} across {orders.length} order{orders.length === 1 ? '' : 's'}. Ordered value {formatExactDisplayMoney(account.orderedValue)}{account.accountState && account.accountState !== 'open' ? `; account ${account.accountState}` : ''}.</p>
    <div className="po-table-wrap"><table className="po-table" aria-label="Ordered value by cost code">
      <thead><tr><th>Cost code</th><th>Orders</th><th className="num">Ordered value</th></tr></thead>
      <tbody>{codes.map(code => <tr key={code.costCodeId || code.costCode}>
        <td>{codeLabel(code)}{code.active === false ? ' (inactive record; historical)' : ''}</td>
        <td>{(code.orders || []).join(', ')}</td>
        <td className="num">{formatExactDisplayMoney(code.orderedValue)}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={2}>Account ordered value</th><td className="num">{formatExactDisplayMoney(account.orderedValue)}</td></tr></tfoot>
    </table></div>
    <details className="po-contract-account__orders"><summary>Orders in this account ({orders.length})</summary>
      <div className="po-table-wrap"><table className="po-table" aria-label="Orders in this subcontract account">
        <thead><tr><th>Order</th><th>Role</th><th>Status</th><th>Lines</th><th className="num">Order value</th></tr></thead>
        <tbody>{orders.map(order => <tr key={order.poNumber}>
          <td>{order.poNumber}{order.joinReason ? <div className="po-package-empty-note">Joined: {order.joinReason}</div> : null}</td>
          <td>{order.role === 'governing' ? 'Governing order' : 'Joined order'}</td>
          <td>{order.state === 'active' ? 'Active' : 'Cancelled (history kept)'}</td>
          <td>{(order.lines || []).map(line => `${line.costCode} ${formatExactDisplayMoney(line.netValue)}`).join('; ')}</td>
          <td className="num">{formatExactDisplayMoney(order.orderNetValue)}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
  </section>;
}
