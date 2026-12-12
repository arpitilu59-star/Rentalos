-- One identity can use both portals. The first role remains its signup preference.
INSERT INTO public.myr_user_roles (user_id, role)
SELECT id, primary_role::public.myr_role FROM public.profiles WHERE primary_role IN ('tenant', 'landlord')
UNION SELECT owner_id, 'landlord'::public.myr_role FROM public.properties WHERE owner_id IS NOT NULL
UNION SELECT tenant_user_id, 'tenant'::public.myr_role FROM public.tenants WHERE tenant_user_id IS NOT NULL
ON CONFLICT (user_id, role) DO NOTHING;

ALTER POLICY "own myr roles insert" ON public.myr_user_roles
WITH CHECK (auth.uid() = user_id AND role IN ('landlord', 'tenant'));

CREATE OR REPLACE FUNCTION public.claim_primary_role(_role text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _role IS NULL OR _role NOT IN ('landlord', 'tenant') THEN RAISE EXCEPTION 'Invalid role'; END IF;

  INSERT INTO public.profiles (id, primary_role) VALUES (uid, _role)
  ON CONFLICT (id) DO UPDATE SET primary_role = excluded.primary_role
  WHERE profiles.primary_role IS NULL;

  INSERT INTO public.myr_user_roles (user_id, role) VALUES (uid, _role::public.myr_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.myr_user_profiles (user_id, display_name)
  SELECT uid, full_name FROM public.profiles WHERE id = uid
  ON CONFLICT (user_id) DO NOTHING;
  IF _role = 'landlord' THEN
    INSERT INTO public.myr_subscriptions (landlord_id, plan) VALUES (uid, 'free')
    ON CONFLICT (landlord_id) DO NOTHING;
  END IF;

  RETURN _role;
END $$;
REVOKE ALL ON FUNCTION public.claim_primary_role(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_primary_role(text) TO authenticated;
