'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Camera, Check, Hash, ImageIcon, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { api, type AuthUser } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, EmptyState, LoadingState, PageHeading, Pill } from '../ui';

const roleLabels: Record<AuthUser['role'], string> = {
  superadmin: 'Superadministrador',
  admin: 'Administrador',
  supervisor: 'Supervisor',
  agent: 'Agente',
};

export function ProfileModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<AuthUser>('/auth/me') });
  const [cover, setCover] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLInputElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');

  const upload = useMutation({
    mutationFn: (file: File) => api.upload('/media', file, { kind: 'image' }),
    onSuccess: () => {
      notify('Imagen subida correctamente', 'success');
      queryClient.invalidateQueries({ queryKey: ['media'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const saveProfileMutation = useMutation({
    mutationFn: (data: { fullName: string; email: string }) => api.put('/auth/preferences', data),
    onSuccess: () => {
      notify('Perfil actualizado correctamente', 'success');
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  useEffect(() => {
    return () => {
      if (cover) URL.revokeObjectURL(cover);
    };
  }, [cover]);

  useEffect(() => {
    return () => {
      if (avatar) URL.revokeObjectURL(avatar);
    };
  }, [avatar]);

  function handleCover(file: File) {
    const previewUrl = URL.createObjectURL(file);
    upload.mutate(file, {
      onSuccess: () => setCover(previewUrl),
      onError: () => URL.revokeObjectURL(previewUrl),
    });
  }

  function handleAvatar(file: File) {
    const previewUrl = URL.createObjectURL(file);
    upload.mutate(file, {
      onSuccess: () => setAvatar(previewUrl),
      onError: () => URL.revokeObjectURL(previewUrl),
    });
  }

  if (me.isLoading) return <LoadingState label="Cargando perfil…" />;

  if (me.isError || !me.data) {
    return (
      <>
        <PageHeading eyebrow="Cuenta" title="Mi perfil" description="Consulta tu información personal y de acceso." />
        <Card>
          <EmptyState
            title="No se pudo cargar tu perfil"
            description="Comprueba tu conexión e inténtalo de nuevo."
            action={<button className="btn btn-sm" type="button" onClick={() => me.refetch()}>Reintentar</button>}
          />
        </Card>
      </>
    );
  }

  const user = me.data;
  const initials = user.fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'U';
  const accountDetails = [
    { label: 'Nombre completo', value: user.fullName || '—', icon: UserRound },
    { label: 'Correo electrónico', value: user.email || '—', icon: Mail },
    { label: 'Nombre de usuario', value: user.username || '—', icon: UserRound },
    { label: 'ID de usuario', value: String(user.publicId ?? user.id), icon: Hash },
  ];

  return (
    <>
      <PageHeading
        eyebrow="Cuenta"
        title="Mi perfil"
        description="Tu identidad y la información del espacio de trabajo."
      />

      <section className="profile-overview" aria-label="Resumen del perfil">
        <div className="profile-cover">
          {cover ? (
            <img src={cover} alt="" />
          ) : (
            <div className="profile-cover-placeholder">
              <ImageIcon size={28} />
              <span>Portada del perfil</span>
            </div>
          )}
          <button
            className="btn btn-sm profile-cover-action"
            type="button"
            onClick={() => coverRef.current?.click()}
            disabled={upload.isPending}
          >
            <Camera size={14} /> {upload.isPending ? 'Subiendo…' : 'Cambiar portada'}
          </button>
          <input
            ref={coverRef}
            className="profile-file-input"
            type="file"
            accept="image/*"
            aria-label="Seleccionar imagen de portada"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) handleCover(file);
              event.currentTarget.value = '';
            }}
          />
        </div>

        <div className="profile-identity">
          <div className="profile-avatar-shell">
            <div className="profile-avatar">
              {avatar ? <img src={avatar} alt={`Foto de ${user.fullName}`} /> : <span>{initials}</span>}
            </div>
            <button
              className="profile-avatar-action"
              type="button"
              aria-label="Cambiar foto de perfil"
              onClick={() => avatarRef.current?.click()}
              disabled={upload.isPending}
            >
              <Camera size={14} />
            </button>
            <input
              ref={avatarRef}
              className="profile-file-input"
              type="file"
              accept="image/*"
              aria-label="Seleccionar foto de perfil"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) handleAvatar(file);
                event.currentTarget.value = '';
              }}
            />
          </div>

          <div className="profile-identity-copy">
            <h2>{user.fullName || 'Usuario'}</h2>
            <p>{user.email}</p>
            {isEditing ? (
              <button type="button" className="btn btn-link" onClick={() => setIsEditing(false)}>
                Cancelar
              </button>
            ) : (
              <button type="button" className="btn btn-link" onClick={() => setIsEditing(true)}>
                Editar perfil
              </button>
            )}
            <div className="profile-identity-tags">
              <Pill color="blue"><ShieldCheck size={12} /> {roleLabels[user.role]}</Pill>
              {user.tenant ? <span className="profile-tenant-tag"><Building2 size={12} /> {user.tenant.name}</span> : null}
            </div>
          </div>
        </div>
      </section>

      <div className="profile-details-grid">
        <Card title="Datos de la cuenta" subtitle="Información asociada a tu usuario" className="profile-card">
          <div className="profile-detail-list">
            {accountDetails.map(({ label, value, icon: Icon }) => (
              <div className="profile-detail" key={label}>
                <span className="profile-detail-icon"><Icon size={16} /></span>
                <div className="profile-detail-copy">
                  <span>{label}</span>
                  <strong title={value}>{value}</strong>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card
          title="Espacio de trabajo"
          subtitle={user.tenant ? 'Organización vinculada a tu cuenta' : 'Información de acceso a la plataforma'}
          className="profile-card"
        >
          {user.tenant ? (
            <div className="profile-workspace">
              <span className="profile-workspace-icon"><Building2 size={21} /></span>
              <div className="profile-workspace-main">
                <strong>{user.tenant.name}</strong>
                <span>{user.tenant.slug}</span>
              </div>
              <Pill color="green">{user.tenant.currency}</Pill>
            </div>
          ) : (
            <EmptyState
              title="Cuenta de plataforma"
              description="Esta cuenta no está asociada a un espacio de trabajo."
            />
          )}

          <div className="profile-access-note">
            <ShieldCheck size={16} />
            <span>Tu rol actual es <strong>{roleLabels[user.role]}</strong>. El acceso a las funciones depende de los permisos asignados.</span>
          </div>
        </Card>
      </div>
      {isEditing ? (
        <div style={{ marginTop: 16 }}>
          <Card title="Editar perfil" subtitle="Modifica tus datos de cuenta" className="profile-card">
            <form className="profile-form" onSubmit={(event) => {
      event.preventDefault();
      saveProfileMutation.mutate({ fullName: fullName, email: email });
    }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label className="label">Nombre completo</label>
                <div style={{ position: 'relative' }}>
                  <UserRound size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
                  <input className="input" style={{ paddingLeft: 36 }} required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nombre y apellido" />
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label className="label">Correo electrónico</label>
                <div style={{ position: 'relative' }}>
                  <Mail size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--muted)' }} />
                  <input className="input" style={{ paddingLeft: 36 }} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@empresa.com" />
                </div>
              </div>
              <div style={{ textAlign: 'right', marginTop: 20 }}>
                <button type="submit" className="btn btn-primary">
                  <Check size={14} /> Guardar cambios
                </button>
                <button type="button" className="btn btn-link" onClick={() => setIsEditing(false)}>
                  Cancelar
                </button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </>
  );
}
