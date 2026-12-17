import React, {useEffect, useRef, useState} from 'react';
import {BadgeCheck, Camera, ContactRound, Mail, ShieldCheck, Trash2, UserRound} from './icons.jsx';
import {Dialog} from './Dialog.jsx';
import {Avatar} from './Avatar.jsx';
import {api, uploadBinary} from '../services/api.js';
import {prepareAvatar, setAvatarVersion, useAvatarSrc} from '../hooks/useAvatar.js';
import {MyCardDialog} from './MyCardDialog.jsx';
import {rolesText} from '../utils/format.js';
import {t} from '../i18n/index.js';

const photoErrors = {
  type: () => t('Выберите изображение PNG, JPEG или WebP.'),
  size: () => t('Файл больше 10 МБ. Выберите другое фото.'),
  small: () => t('Фото слишком маленькое: нужно не меньше 32 пикселей.'),
  encode: () => t('Браузер не смог подготовить фото. Попробуйте другой файл.'),
};

// Личный профиль: фото меняет сотрудник; должность, контакты и роли ведут кадры и администрация.
export function ProfileDialog({user, onClose, onActivity}) {
  const [card, setCard] = useState(false), [profile, setProfile] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const file = useRef(null);
  const src = useAvatarSrc(user.id);
  useEffect(() => {
    api('/profile').then(p => { setProfile(p); setAvatarVersion(user.id, p.avatar?.version); }).catch(e => setError(e.message));
  }, [user.id]);
  const run = async (action, done) => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); setNotice(done); } catch (e) { setError(photoErrors[e.message]?.() || e.message); } finally { setBusy(false); }
  };
  const choose = event => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (picked) run(async () => {
      const result = await uploadBinary('/profile/avatar', await prepareAvatar(picked));
      setAvatarVersion(user.id, result.version);
      setProfile(p => ({...p, avatar: result}));
    }, t('Фото профиля сохранено.'));
  };
  const remove = () => run(async () => {
    await api('/profile/avatar', {method: 'DELETE'});
    setAvatarVersion(user.id, null);
    setProfile(p => ({...p, avatar: null}));
  }, t('Фото профиля удалено.'));
  const footer = <><button type="button" className="button secondary" disabled={busy} onClick={() => setCard(true)}>{t('Моя карточка')}</button>
    <button type="button" className="button secondary" disabled={busy} onClick={onActivity}>{t('Моя активность')}</button>
    <button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t('Закрыть')}</button></>;
  const pickPhoto = () => file.current?.click();
  const details = profile && [
    {icon: BadgeCheck, label: t('Должность'), value: profile.position},
    {icon: UserRound, label: t('Логин'), value: user.login},
    {icon: ContactRound, label: t('Табельный номер'), value: profile.employeeCode},
    {icon: Mail, label: t('Электронная почта'), value: profile.email},
    {icon: ShieldCheck, label: t('Двухфакторная защита'), value: profile.twoFactorEnabled ? t('Включена') : t('Выключена'), tone: profile.twoFactorEnabled ? 'on' : 'off'},
  ];
  return <><Dialog title={t('Мой профиль')} busy={busy} onClose={onClose} footer={footer}>
    <div className="fz-profile">
      <div className="fz-profile-head">
        <span className="fz-profile-avatar" data-busy={busy || undefined}>
          <Avatar key={src || 'initials'} name={user.fullName} src={src} size={96}/>
          {/* Duplicates the button below for mouse and touch; keyboard users get the labelled button. */}
          <button type="button" className="fz-profile-avatar-edit" tabIndex={-1} aria-hidden="true" disabled={busy} onClick={pickPhoto}><Camera size={16}/></button>
        </span>
        <div>
          <strong>{user.fullName}</strong>
          {user.roles.length
            ? <ul className="fz-profile-roles" aria-label={t('Роли')}>{user.roles.map(role => <li key={role}>{rolesText([role])}</li>)}</ul>
            : <span>{rolesText(user.roles)}</span>}
        </div>
      </div>
      <div className="fz-profile-photo">
        <div className="fz-profile-photo-actions">
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={choose}/>
          <button type="button" className="button secondary small" disabled={busy} onClick={pickPhoto}><Camera size={16} aria-hidden="true"/>{profile?.avatar ? t('Заменить фото') : t('Загрузить фото')}</button>
          {profile?.avatar && <button type="button" className="text-btn" disabled={busy} onClick={remove}><Trash2 size={15} aria-hidden="true"/>{t('Удалить фото')}</button>}
        </div>
        <small className="muted">{t('Фото обрезается до квадрата 256×256 и сохраняется без метаданных (EXIF, геопозиция).')}</small>
      </div>
      {details && <dl className="fz-profile-details">{details.map(({icon: Icon, label, value, tone}) => <div key={label}>
        <Icon size={20} aria-hidden="true"/>
        <dt>{label}</dt>
        <dd data-tone={tone}>{value || '—'}</dd>
      </div>)}</dl>}
      {!profile && !error && <div className="fz-profile-skeleton" role="status" aria-label={t('Загрузка…')}><i/><i/><i/><i/></div>}
      {profile && <p className="fz-profile-note muted">{t('Должность, роли и контакты назначает администрация в кадровой карточке.')}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  </Dialog>{card && <MyCardDialog onClose={() => setCard(false)}/>}</>;
}
