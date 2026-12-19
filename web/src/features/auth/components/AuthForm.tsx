import { useState, type FormEvent } from 'react';
import { Loader2, LogIn, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  loginSchema,
  registerSchema,
  validate,
  type FieldErrors,
  type RegisterInput,
} from '@/core/auth/types';
import { getErrorMessage } from '@/core/http/apiError';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useLoginMutation, useRegisterMutation } from '../hooks/useAuth';
import { getSafeRedirect } from '../redirect';

interface AuthFormProps {
  mode: 'login' | 'register';
}

export function AuthForm({ mode }: AuthFormProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const loginMutation = useLoginMutation();
  const registerMutation = useRegisterMutation();
  const [values, setValues] = useState<RegisterInput>({ name: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<RegisterInput>>({});

  const isRegister = mode === 'register';
  const mutation = isRegister ? registerMutation : loginMutation;
  const Icon = isRegister ? UserPlus : LogIn;
  const redirect = getSafeRedirect(searchParams.get('redirect'));
  const alternateHref = `${isRegister ? '/login' : '/register'}${
    redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''
  }`;

  const update = (field: keyof RegisterInput) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = isRegister
      ? validate(registerSchema, values)
      : validate(loginSchema, { email: values.email, password: values.password });

    if (!result.success) {
      setFieldErrors(result.errors);
      return;
    }

    setFieldErrors({});

    try {
      if (isRegister) {
        await registerMutation.mutateAsync(result.data as RegisterInput);
      } else {
        await loginMutation.mutateAsync(result.data);
      }
      navigate(redirect, { replace: true });
    } catch {
      // 错误信息由 mutation.error 渲染
    }
  }

  const fieldError = (field: keyof RegisterInput) =>
    fieldErrors[field] ? t(fieldErrors[field]) : null;

  return (
    <section className="mx-auto w-full max-w-[440px] space-y-7 rounded-2xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] p-8 shadow-[0_14px_40px_-18px_rgba(15,23,42,0.18)]">
      <div className="space-y-1.5">
        <span className="inline-flex items-center rounded-full bg-[var(--ghostops-pill)] px-3 py-1 text-[11px] font-semibold text-primary">
          GhostOps Studio
        </span>
        <h1 className="pt-1 text-[26px] font-bold tracking-tight text-[var(--ghostops-ink)]">
          {t(`auth.${mode}.title`)}
        </h1>
        <p className="text-[13px] text-[var(--ghostops-ink-muted)]">
          {t(`auth.${mode}.description`)}
        </p>
      </div>

      <form className="space-y-4" noValidate onSubmit={handleSubmit}>
        {isRegister ? (
          <FormField label={t('auth.fields.name')} error={fieldError('name')}>
            <Input
              className="h-11 rounded-xl border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] focus-visible:ring-primary"
              value={values.name}
              autoComplete="name"
              onChange={update('name')}
            />
          </FormField>
        ) : null}

        <FormField label={t('auth.fields.email')} error={fieldError('email')}>
          <Input
            className="h-11 rounded-xl border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] focus-visible:ring-primary"
            value={values.email}
            type="email"
            autoComplete="email"
            onChange={update('email')}
          />
        </FormField>

        <FormField label={t('auth.fields.password')} error={fieldError('password')}>
          <Input
            className="h-11 rounded-xl border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] focus-visible:ring-primary"
            value={values.password}
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            onChange={update('password')}
          />
        </FormField>

        {mutation.error ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 dark:text-rose-300"
          >
            {getErrorMessage(mutation.error, t('auth.unknownError'))}
          </p>
        ) : null}

        <Button
          className="ghostops-primary-shadow h-11 w-full rounded-xl bg-primary text-white font-semibold hover:opacity-90"
          type="submit"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? <Loader2 className="animate-spin" /> : <Icon />}
          {t(`auth.${mode}.submit`)}
        </Button>
      </form>

      <p className="text-center text-xs text-[var(--ghostops-ink-muted)]">
        {t(`auth.${mode}.alternateText`)}{' '}
        <Link
          className="font-semibold text-primary underline-offset-4 hover:underline"
          to={alternateHref}
        >
          {t(`auth.${mode}.alternateAction`)}
        </Link>
      </p>
    </section>
  );
}
