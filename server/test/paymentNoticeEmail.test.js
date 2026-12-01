const test = require('node:test');
const assert = require('node:assert/strict');
const { composeNoticeEmail, attachmentName, ukDate } = require('../services/paymentNoticeEmail');

const payload = {
  presentation: {
    payer: { name: 'Valhalla Homes Ltd' },
    payee: { name: 'Notice Test Contractor Ltd', contactName: 'Sam Patel' },
    development: { name: 'Welford Road' },
    package: { poReference: 'S0017', description: 'External works' },
  },
  notice: { timetable: { contractualValuationDate: '2026-11-30', finalDateForPayment: '2026-12-28' } },
};
const sender = { displayName: 'Valhalla Homes Commercial', replyTo: 'commercial@valhalla.example' };

test('subcontractor email is concise UK commercial wording with contractual references', () => {
  const email = composeNoticeEmail({ payload, reference: 'PN-S0017-005', notifiedSum: 6175, basis: 'Certificate 5 assessment of works and variations to date.', sender, certificateNumber: 5 });
  assert.equal(email.subject, 'Valhalla Homes Ltd Payment Notice PN-S0017-005 - Welford Road - Certificate 5');
  assert.match(email.text, /^Dear Sam Patel,/);
  assert.match(email.text, /Subcontract order: S0017 - External works/);
  assert.match(email.text, /Certificate 5 \(valuation date 30 November 2026\)/);
  assert.match(email.text, /Notified sum: £6,175\.00/);
  assert.match(email.text, /Final date for payment: 28 December 2026/);
  assert.match(email.text, /For and on behalf of Valhalla Homes Ltd/);
  assert.equal(email.filename, 'Payment Notice PN-S0017-005 - Welford Road - Certificate 5.pdf');
  // Subcontractor-facing wording carries no internal or provider terminology.
  assert.doesNotMatch(email.text, /GBP|provider|dispatch|envelope|contractual service|unverified|instruction/i);
});

test('credit notified sums keep their sign and missing optional facts are omitted rather than invented', () => {
  const email = composeNoticeEmail({ payload: { presentation: { payer: { name: 'Valhalla Homes Ltd' }, payee: { name: 'Notice Test Contractor Ltd' } } }, reference: 'PN-1', notifiedSum: -6650, basis: '', sender: { displayName: 'Valhalla Homes Ltd', replyTo: 'qs@valhalla.example' } });
  assert.match(email.text, /^Dear Notice Test Contractor Ltd,/);
  assert.match(email.text, /Notified sum: -£6,650\.00/);
  assert.doesNotMatch(email.text, /Development:|Certificate|Final date|Basis of calculation|For and on behalf/);
  assert.equal(email.subject, 'Valhalla Homes Ltd Payment Notice PN-1');
});

test('header and file-name injection is neutralised', () => {
  const email = composeNoticeEmail({ payload: { presentation: { payer: { name: 'Payer\r\nBcc: x@y' }, development: { name: 'Plot 3/4: "North"' } } }, reference: 'PN-2', notifiedSum: 1, sender });
  assert.doesNotMatch(email.subject, /[\r\n]/);
  assert.equal(attachmentName(['Payment Notice PN-2', 'Plot 3/4: "North"']), 'Payment Notice PN-2 - Plot 3-4- -North-.pdf');
  assert.equal(ukDate('not a date'), null);
});
