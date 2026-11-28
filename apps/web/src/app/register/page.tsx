import { redirect } from 'next/navigation';

/** Ruta histórica: se mantiene y redirige al formulario de registro consolidado. */
export default function RegisterPage() {
  redirect('/registro');
}
