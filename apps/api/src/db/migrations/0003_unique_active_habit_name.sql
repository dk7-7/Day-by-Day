-- 1. Merge any existing active duplicate habits (case- and whitespace-insensitive)
DO $$
DECLARE
  grp RECORD;
  dup RECORD;
  lg RECORD;
  existing_log RECORD;
  new_log_id TEXT;
BEGIN
  FOR grp IN
    SELECT
      user_id,
      lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) AS norm_name,
      (array_agg(id ORDER BY created_at ASC, id ASC))[1] AS keep_id
    FROM habits
    WHERE archived = false
    GROUP BY user_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))
    HAVING count(*) > 1
  LOOP
    FOR dup IN
      SELECT id
      FROM habits
      WHERE user_id = grp.user_id
        AND archived = false
        AND lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = grp.norm_name
        AND id <> grp.keep_id
    LOOP
      FOR lg IN
        SELECT * FROM habit_logs WHERE habit_id = dup.id
      LOOP
        SELECT * INTO existing_log
        FROM habit_logs
        WHERE habit_id = grp.keep_id AND local_date = lg.local_date
        LIMIT 1;

        IF existing_log IS NULL THEN
          new_log_id := grp.keep_id || '_' || lg.local_date;
          UPDATE habit_logs
          SET id = new_log_id, habit_id = grp.keep_id
          WHERE id = lg.id;
        ELSIF lg.updated_at > existing_log.updated_at THEN
          UPDATE habit_logs
          SET value = lg.value,
              status = lg.status,
              source = lg.source,
              updated_at = lg.updated_at
          WHERE id = existing_log.id;
          DELETE FROM habit_logs WHERE id = lg.id;
        ELSE
          DELETE FROM habit_logs WHERE id = lg.id;
        END IF;
      END LOOP;

      DELETE FROM habits WHERE id = dup.id;
    END LOOP;
  END LOOP;
END $$;

-- 2. Enforce unique active habit name per user
CREATE UNIQUE INDEX IF NOT EXISTS habits_user_active_name_uq
  ON habits (user_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')))
  WHERE archived = false;
