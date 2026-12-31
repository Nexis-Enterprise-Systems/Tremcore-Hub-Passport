'use strict';
// The wording of the voucher email (hub > Prices & vouchers). A pure function, so the hub can show exactly what will be sent before it goes.
// v = the voucher (a row of `packages`), prices = the standard prices, link = the sign-up link with the voucher filled in.
function voucherMail(v, name, prices, link) {
  const gbp = (p) => '\u00a3' + (p / 100).toFixed(2), first = String(name || '').trim().split(/\s+/)[0];
  const ABOUT = { toolbox_talks: 'Toolbox Talks: short safety talks for your team, signed on the phone', staff_signin: 'Staff Clock In / Out: staff clock in and out, with their hours worked out for you', posters: 'Poster Generator: ready-made notices and posters' };
  const items = (v.includes_passport ? ['Compliance Passport: your certificates, due dates and reminders in one place'] : []).concat((v.extras || []).map((c) => ABOUT[c] || c));
  const std = (v.includes_passport ? prices.monthly[0] : 0) + (v.extras || []).reduce((t, c) => t + (((prices.extras || []).find((e) => e.code === c) || {}).price_pence || 0), 0);
  const lines = ['Hello' + (first ? ' ' + first : '') + ',', '', 'Thank you for your interest in Tremcore. Here is your voucher.', '', 'It unlocks:', ...items.map((t) => '- ' + t), '',
    'Your price: ' + gbp(v.monthly_first_pence) + ' a month for your first site' + (std > v.monthly_first_pence ? ' (normally ' + gbp(std) + ')' : '') + '. ' + (v.monthly_extra_pence ? 'Each extra site is ' + gbp(v.monthly_extra_pence) + ' a month.' : 'Extra sites are included.') + ' You can also pay yearly and save 15%.', '',
    'To get started, sign up using this link. Your voucher is already filled in: ' + link, 'Your voucher code: ' + String(v.code).toUpperCase(), '', 'If you have any questions, just reply to this email.', '', 'Kind regards,', 'Tremcore Ltd'];
  return { subject: 'Your Tremcore voucher', lines };
}
if (typeof module !== 'undefined') module.exports = { voucherMail };
