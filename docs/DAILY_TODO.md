# Daily to-do on the Activities dashboard

The Activities tab shows a "Today's to-do" card above the activity list. It reads
`public.vhpms_daily_todo` for today's date in Lusaka time and lets the signed-in
owner tick items done. Ticks save to Supabase, so they show on every device.

- Table and access rules: `sql/20261215_daily_todo.sql`. A signed-in user can
  read only their own rows and change only `done`. Nobody can add rows from VPMS.
- Rows are written each morning by the Daily todo refresh, server side, through
  the Supabase connector. It writes the same three to six checklist lines that go
  on the Daily todo page.

## Writing today's list (morning refresh)

Replace OWNER_ID with the owner's auth user id and the date with today's Lusaka
date. Double any single quote inside a title. Re-running keeps a tick on any
line whose wording didn't change.

```sql
INSERT INTO public.vhpms_daily_todo (user_id, todo_date, position, title)
VALUES
  ('OWNER_ID', '2026-12-15', 1, 'First checklist line'),
  ('OWNER_ID', '2026-12-15', 2, 'Second checklist line')
ON CONFLICT (user_id, todo_date, position) DO UPDATE
SET title = EXCLUDED.title,
    done = CASE WHEN public.vhpms_daily_todo.title = EXCLUDED.title THEN public.vhpms_daily_todo.done ELSE false END;

DELETE FROM public.vhpms_daily_todo
WHERE user_id = 'OWNER_ID' AND todo_date = '2026-12-15' AND position > 2;
```
