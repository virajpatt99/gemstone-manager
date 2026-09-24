-- Owner login for Viraj. Mobile stored as 10 digits (matches app convention).
-- Log in with:  mobile 8306409871  /  PIN 1234
INSERT INTO public.users (name, mobile, pin_hash, role, status)
VALUES ('Viraj', '8306409871', '$2b$10$FoiyDOkE2QFgnJuyP8r7/O3amdLD/kuVgUm1etyrnZUf2jdAwq0T6', 'owner', 'active')
ON CONFLICT (mobile) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, role = 'owner', name = EXCLUDED.name;
