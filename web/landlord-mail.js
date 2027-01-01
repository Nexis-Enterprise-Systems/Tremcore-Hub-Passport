'use strict';
// The wording of the landlord sub-hub emails. Pure functions; the line holding the link becomes the gold button (fromLines).
const gbp = (p) => '\u00a3' + (p / 100).toFixed(2), first = (n) => String(n || '').trim().split(/\s+/)[0];
// Staff read this, change anything they like, and press send.
function landlordInvite(l) {
  const f = first(l.contact_name);
  return { subject: 'Your Tremcore landlord hub is ready' + (f ? ', ' + f : ''), text: ['Hello' + (f ? ' ' + f : '') + ',', '', 'Your landlord hub for ' + l.name + ' is ready to open. It shows you, on one screen, whether every one of your premises is up to date with its safety checks.', '',
    'With it you can:', '- See a score for every site, and what needs attention first', '- Choose the checks you want to see at each one', '- Invite your tenants yourself, and decide who pays and who keeps the records', '',
    'The hub is free to you. Each site is ' + gbp(l.price_per_site_pence) + ' a month, paid by you or by your tenant, whichever you choose.', '', 'Press the button below, choose a password, and you are in.', '', 'If you have any questions, just reply to this email.', '', 'Kind regards,', 'Tremcore Ltd'].join('\n') };
}
function tenantInvite(i) {
  const f = first(i.contact), checks = i.checks || [];
  return { subject: i.landlord + ' has invited you to Tremcore', text: ['Hello' + (f ? ' ' + f : '') + ',', '', i.landlord + ', your landlord at ' + [i.site, i.address, i.postcode].filter(Boolean).join(', ') + ', uses Tremcore to keep track of safety checks. They have set up a compliance passport for your premises.', '',
    'It keeps your certificates and due dates in one place, and reminds you before anything runs out. You run it, and your records belong to you.', '',
    i.paid_by === 'landlord' ? 'There is nothing for you to pay. ' + i.landlord + ' is covering the cost.' : 'It is ' + gbp(i.price_pence) + ' a month, the price agreed with your landlord. You can cancel at any time with one month\u2019s notice.', '',
    'What your landlord will see: whether these checks are in date, and when they are due. They cannot open your certificates, notes or anything else.', ...checks.map((c) => '- ' + c), '',
    'Press the button below to choose a password and open it.', '', 'If you were not expecting this, check with ' + i.landlord + ' first, or reply to this email.', '', 'Kind regards,', 'Tremcore Ltd'].join('\n') };
}
function tenantReleased(r) {
  const f = first(r.name);
  return { subject: 'Your Tremcore passport for ' + r.site, text: ['Hello' + (f ? ' ' + f : '') + ',', '', r.landlord_name + ' has stopped paying for your Tremcore passport for ' + r.site + '. They can no longer see anything in it.', '',
    'Your records are safe and your passport stays open for the next 30 days at no charge. After that, you can carry on for ' + gbp(r.price) + ' a month: just sign in and you will be asked to pay. If you would rather not, you do not need to do anything.', '', 'If you would like a copy of your records, reply to this email.', '', 'Kind regards,', 'Tremcore Ltd'].join('\n') };
}
if (typeof module !== 'undefined') module.exports = { landlordInvite, tenantInvite, tenantReleased };
