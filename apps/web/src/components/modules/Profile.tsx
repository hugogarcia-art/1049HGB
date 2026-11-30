'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, ImageIcon, Save, User } from 'lucide-react';
import { api, type AuthUser } from '@/lib/api';
import { useToast } from '../Providers';
import { Card, LoadingState, PageHeading } from '../ui';

export function ProfileModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<AuthUser>('/auth/me') });

  const [cover, setCover] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLInputElement>(null);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const result: any = await api.upload('/media', file, { kind: 'image' });
      return result;
    },
    onSuccess: (result: any) => {
      notify('Imagen subida correctamente', 'success');
      queryClient.invalidateQueries({ queryKey: ['media'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  async function handleCover(file: File) {
    const url = URL.createObjectURL(file);
    setCover(url);
    await upload.mutateAsync(file);
  }

  async function handleAvatar(file: File) {
    const url = URL.createObjectURL(file);
    setAvatar(url);
    await upload.mutateAsync(file);
  }

  if (me.isLoading) return <LoadingState />;
  if (!me.data) return null;
  const user = me.data;

  return (
    <>
      <PageHeading eyebrow="Mi espacio" title="Mi perfil" description="Gestiona tu portada, foto de perfil y datos personales." />

      {/* Portada */}
      <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', height: 220, background: 'linear-gradient(135deg, rgba(59,130,246,0.3), rgba(245,158,11,0.2))', border: '1px solid var(--border)' }}>
        {cover ? (
          <img src={cover} alt="portada" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: 'var(--muted)', fontSize: 13 }}>
            <ImageIcon size={32} style={{ marginBottom: 8 }} />
            Sin portada
          </div>
        )}
        <button
          className="btn btn-sm"
          type="button"
          style={{ position: 'absolute', bottom: 12, right: 12 }}
          onClick={() => coverRef.current?.click()}
          disabled={upload.isPending}
        >
          <Camera size={14} /> {upload.isPending ? 'Subiendo…' : 'Cambiar portada'}
        </button>
        <input ref={coverRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleCover(f); e.target.value = ''; }} />
      </div>

      {/* Avatar + datos */}
      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', marginTop: 18, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative' }}>
          <div style={{ width: 96, height: 96, borderRadius: '50%', overflow: 'hidden', border: '3px solid var(--border)', background: 'var(--glass-strong)', display: 'grid', placeItems: 'center' }}>
            {avatar ? (
              <img src={avatar} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <User size={40} style={{ color: 'var(--muted)' }} />
            )}
          </div>
          <button
            className="btn btn-sm"
            type="button"
            style={{ position: 'absolute', bottom: 0, right: 0, borderRadius: '50%', padding: 6 }}
            onClick={() => avatarRef.current?.click()}
            disabled={upload.isPending}
          >
            <Camera size={12} />
          </button>
          <input ref={avatarRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleAvatar(f); e.target.value = ''; }} />
        </div>

        <div style={{ flex: 1, minWidth: 280 }}>
        <Card title="Datos personales" subtitle="Información de tu cuenta">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              ['ID de usuario', user.publicId ?? user.id],
              ['Nombre', user.fullName],
              ['Correo', user.email],
              ['Usuario', user.username ?? '—'],
              ['Rol', user.role],
              ['Empresa', user.tenant?.name ?? '—'],
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderBottom: '1px solid var(--border-soft)', paddingBottom: 8 }}>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</span>
                <strong style={{ fontSize: 11, textAlign: 'right' }}>{value}</strong>
              </div>
            ))}
          </div>
        </Card>
      </div>
      </div>
    </>
  );
}
