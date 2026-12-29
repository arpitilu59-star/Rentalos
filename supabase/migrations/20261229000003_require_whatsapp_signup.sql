-- Deploy after the OTP clients. Existing accounts retain password + email OTP login.
create trigger wa_signup_required before insert on auth.users
  for each row when (new.email_confirmed_at is null and new.email is not null)
  execute function public.wa_signup_required();
