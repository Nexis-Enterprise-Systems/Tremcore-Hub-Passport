'use strict';
// The wording of the Tremcore Managed invitation (hub > Tremcore Managed > box 5). A pure function; staff can change the words before it is sent.
function managedMail(co, props, info) {
  const gbp = (p) => '\u00a3' + (p / 100).toFixed(2), first = String(co.contact_name || '').trim().split(/\s+/)[0];
  const managed = props.filter((p) => p.managed !== false), other = props.filter((p) => p.managed === false);
  const total = props.reduce((t, p) => t + (p.managed === false ? 0 : p.managed_pence || 0) + (p.passport_pence || 0), 0);
  const n = (c, one, many) => c + ' ' + (c === 1 ? one : many);
  const lines = ['Hello' + (first ? ' ' + first : '') + ',', '', 'It was good to meet you at ' + (props[0] ? props[0].name : co.name) + '. Your Tremcore passport is set up and ready to open.', '',
    'Tremcore now looks after the core compliance for:', ...managed.map((p) => '- ' + p.name + ', ' + [p.address, p.postcode].filter(Boolean).join(', ')), ...(other.length ? ['', 'Also in your passport, looked after by you:', ...other.map((p) => '- ' + p.name + ', ' + [p.address, p.postcode].filter(Boolean).join(', '))] : []), '',
    'Already in there for you:', '- ' + n(info.checks, 'core check', 'core checks') + (info.documents ? ' and ' + n(info.documents, 'certificate', 'certificates') : ''),
    ...(info.plans ? ['- Your floor plan, showing where to turn off the gas, water and electric'] : []), ...(info.tasks ? ['- ' + n(info.tasks, 'task', 'tasks')] : []), ...(info.staff ? ['- ' + n(info.staff, 'member of staff', 'members of staff')] : []), '- Toolbox Talks and Clock In / Out, both included', '',
    total ? 'Your price is ' + gbp(total) + ' a month, as we agreed. You can pay by card, which opens it straight away, or by Direct Debit, which opens it once the first payment clears in a few days.' : 'There is nothing to pay.', '',
    'Press the button below, choose a password, and you are in.', '', 'If you have any questions, just reply to this email.', '', 'Kind regards,', 'Tremcore Ltd'];
  return { subject: 'Your Tremcore passport is ready, ' + (first || co.name), text: lines.join('\n') };
}
// The gentle follow-up when they have not signed up after a few days. Staff read it, change anything, and press send: it never goes by itself.
function managedChaser(co, props) {
  const first = String(co.contact_name || '').trim().split(/\s+/)[0], total = props.reduce((t, p) => t + (p.managed === false ? 0 : p.managed_pence || 0) + (p.passport_pence || 0), 0);
  return { subject: (first ? first + ', your' : 'Your') + ' Tremcore passport is still waiting for you', text: ['Hello' + (first ? ' ' + first : '') + ',', '',
    'In case my last email got buried, here is your link again. Your passport for ' + (props[0] ? props[0].name : co.name) + ' is set up and waiting, and opening it only takes a couple of minutes.', '',
    ...(total ? ['The price is \u00a3' + (total / 100).toFixed(2) + ' a month, as we agreed.', ''] : []),
    'Press the button below, choose a password, and you are in.', '', 'If anything is holding you up, or you have changed your mind, just reply and let us know.', '', 'Kind regards,', 'Tremcore Ltd'].join('\n') };
}
if (typeof module !== 'undefined') module.exports = { managedMail, managedChaser };
