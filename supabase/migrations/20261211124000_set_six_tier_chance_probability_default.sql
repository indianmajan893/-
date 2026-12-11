ALTER TABLE public.rooms
ALTER COLUMN chance_probabilities
SET DEFAULT '{"超大当たり":1,"大当たり":9,"中当たり":40,"小当たり":40,"ハズレ":9,"大外れ":1}'::jsonb;
