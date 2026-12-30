import {useEffect} from 'react';
import {api} from '../services/api.js';
import {usePageData} from '../hooks/usePageData.js';
import {erpOnly} from './access.js';
import {t} from '../i18n/index.js';

// Общие справочники приложения и выбор кассы по умолчанию.
export function useReferenceData({user, roles, can, enabled, revision, route, navigate, onSeparated}) {
  // Driver-only accounts have no access to shared directories (the server answers 403).
  const driverOnly = roles.length > 0 && roles.every(role => role === 'driver');
  const resources = usePageData('resources:' + user?.id + ':' + revision, async signal => {
    const [boxes, categories, parties, org, roleList, access, auditOptions, representatives, security] = await Promise.all([
      ...['/cashboxes', '/categories', '/counterparties', '/settings', '/roles'].map(path =>
        erpOnly(roles) && (path === '/cashboxes' || path === '/categories') || driverOnly && path === '/counterparties' ? Promise.resolve([])
          : driverOnly && path === '/settings' ? Promise.resolve({name: t('ООО «Фаиза»'), currency: 'TJS'}) : api(path, {signal})),
      can.admin ? api('/access', {signal}) : Promise.resolve([]),
      can.audit ? api('/audit/options', {signal}) : Promise.resolve(null),
      can.collect ? api('/representatives', {signal}) : Promise.resolve([]),
      can.admin ? api('/settings/security', {signal}).catch(() => null) : Promise.resolve(null)]);
    onSeparated(security?.separateAdminDuties === true);
    return {boxes, categories, parties, org, roles: roleList, access, auditOptions, representatives};
  }, enabled);
  const refs = resources.data || {boxes: [], categories: [], parties: [], org: {name: t('ООО «Фаиза»'), currency: 'TJS'}, roles: []};
  useEffect(() => {
    if (resources.status === 'success' && !refs.boxes.some(b => String(b.id) === route.box)) navigate({box: String(refs.boxes[0]?.id || ''), index: 1}, {replace: true});
  }, [resources.status, resources.data, route.box, navigate]);
  return {resources, refs};
}
