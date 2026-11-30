export type AuthFlow = 'signin' | 'signup' | 'forgot' | 'oauth' | 'update_password';

export interface FormattedAuthError {
  code: string;
  message: string;
}

/**
 * Normalizes Supabase Auth errors into actionable, user-facing messages.
 */
export function formatAuthError(
  error: { message?: string; code?: string; status?: number },
  flow: AuthFlow
): FormattedAuthError {
  const rawMessage = (error.message || '').trim();
  const lower = rawMessage.toLowerCase();
  const code = error.code || (error.status ? `http_${error.status}` : 'auth_error');

  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return {
      code,
      message:
        'Email or password did not match. Double-check your password, use "Forgot password?" below, or continue with Google.',
    };
  }

  if (code === 'email_not_confirmed' || lower.includes('email not confirmed')) {
    return {
      code,
      message:
        'Your email is not confirmed yet. Check your inbox (and spam folder) for the confirmation link.',
    };
  }

  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    error.status === 429 ||
    lower.includes('rate limit')
  ) {
    return {
      code,
      message:
        flow === 'forgot' || flow === 'signup'
          ? 'Email limit reached temporarily (Supabase allows a few emails per hour). Please wait a few minutes or continue with Google.'
          : 'Too many attempts right now. Please wait a minute and try again.',
    };
  }

  if (code === 'user_already_exists' || lower.includes('already registered')) {
    return {
      code,
      message:
        'An account with this email already exists. Switch to the Sign In tab, or use "Forgot password?" to set a password.',
    };
  }

  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider')
  ) {
    return {
      code: 'oauth_provider_disabled',
      message:
        'Google sign-in is not enabled yet in Supabase Authentication → Providers. Use Email & Password below or enable the Google provider.',
    };
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    error.status === 502 ||
    error.status === 503 ||
    error.status === 504
  ) {
    return {
      code,
      message: 'Unable to reach the authentication server right now. Please try again in a moment.',
    };
  }

  return {
    code,
    message:
      rawMessage && rawMessage.toLowerCase() !== 'error'
        ? rawMessage
        : `Authentication failed (${code}). Please check your details and try again.`,
  };
}
