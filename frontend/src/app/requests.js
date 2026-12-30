import {t} from '../i18n/index.js';

// Запрос, который отправляет общий диалог приложения, по его виду.
export function modalRequest(m, data) {
  let path, method = 'POST', body = data;
  if (m.kind === 'operation') { body = {...data, clearCounterparty: data.counterpartyId === null}; delete body.postNow; path = '/operations' + (m.row ? '/' + m.row.id : ''); method = m.row ? 'PATCH' : 'POST'; }
  if (m.kind === 'confirm') { path = '/operations/' + m.row.id + '/post'; body = {expectedVersion: m.row.version}; }
  if (m.kind === 'remove') { path = '/operations/' + m.row.id + '?version=' + m.row.version; method = 'DELETE'; body = undefined; }
  if (m.kind === 'reverse') path = '/operations/' + m.row.id + '/reversals';
  if (m.kind === 'categories') { path = '/categories'; body = {...data, parentId: null}; }
  if (m.kind === 'counterparties') path = '/counterparties';
  if (m.kind === 'cashboxes') { path = '/cashboxes'; body = {...data, currencyId: Number(data.currencyId), branchId: Number(data.branchId), balanceLimit: data.balanceLimit || null}; }
  if (m.kind === 'users') { path = '/users'; body = {...data, mustChangePassword: true}; }
  if (m.kind === 'submit') { path = '/operations/' + m.row.id + '/submit'; body = {expectedVersion: m.row.version}; }
  if (m.kind === 'resetPassword') { path = '/users/' + m.row.id + '/password-reset-link'; body = {password: data.password, reason: data.reason}; }
  if (m.kind === 'resetTwoFactor') { path = '/users/' + m.row.id + '/two-factor-reset'; body = {password: data.password, reason: data.reason}; }
  if (m.kind === 'access') { path = '/access'; body = {userId: data.userId, cashboxId: Number(data.cashboxId)}; }
  if (m.kind === 'revokeAccess') { path = '/access/' + m.access.userId + '/' + m.access.cashboxId; method = 'DELETE'; body = undefined; }
  if (m.kind === 'directoryEdit') { path = '/' + m.directory + '/' + m.row.id; method = 'PATCH'; body = {name: data.name, active: data.active === 'true'}; }
  if (m.kind === 'editUser') { path = '/users/' + m.row.id; method = 'PATCH'; body = {fullName: data.fullName, roles: data.roles, confirmPassword: data.confirmPassword || undefined}; }
  return {path, method, body};
}

export function successMessage(kind) {
  if (kind === 'operation') return t('Черновик сохранён. Проверьте и проведите документ.');
  if (kind === 'confirm') return t('Документ проведён. Остаток обновлён.');
  if (kind === 'submit') return t('Документ отправлен на согласование.');
  if (kind === 'reverse') return t('Обратный черновик создан. Проведите его для изменения остатка.');
  if (kind === 'resetPassword') return t('Ссылка для сброса пароля создана.');
  if (kind === 'resetTwoFactor') return t('Двухфакторный вход сотрудника сброшен, его сеансы завершены.');
  if (kind === 'revokeAccess') return t('Доступ к кассе отозван.');
  return t('Изменения сохранены');
}

// «Сохранить и провести»: черновик, затем проведение с его версией.
// Ошибка создания выбрасывается (форма остаётся, повтор идёт с тем же requestKey).
// Ошибка после создания возвращается вместе с черновиком: второй документ создавать нельзя.
export async function saveAndPost(send, {path, method, body}) {
  const draft = await send(path, {method, body});
  if (draft.requiresApproval) return {operation: draft, posted: false};
  const reread = fallback => send('/operations/' + draft.id).catch(() => fallback);
  try {
    const result = await send('/operations/' + draft.id + '/post', {method: 'POST', body: {expectedVersion: draft.version}});
    return {operation: await reread(result), posted: true};
  } catch (error) {
    // Ответ о проведении мог потеряться: состояние документа решает сервер.
    const operation = await reread(draft);
    return operation.status === 'posted' ? {operation, posted: true} : {operation, posted: false, error};
  }
}
