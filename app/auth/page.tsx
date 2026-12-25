import AuthForm from '@/components/auth/AuthForm'
import { authOptions } from '@/lib/authOptions'

export default async function AuthPage() {
  return <AuthForm options={await authOptions()} />
}
