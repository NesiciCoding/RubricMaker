-- Live writing session lifecycle (Phase 43 follow-up).
--
-- Two gaps the teacher console and the student join screen need:
--   1. A finals text can be sent to grading but not taken back. Undoing the hand-off clears the
--      response markers, so the same text can be sent again cleanly.
--   2. Joining a session that exists but is already voting/finals/closed reported `invalid_code`,
--      which reads as "wrong code" to a student who scanned the right board. Those codes now raise
--      `session_closed` so the join screen can explain what actually happened.

create or replace function public.clear_live_writing_grading_handoff(
    p_session_id uuid,
    p_round_index int,
    p_participant_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.live_writing_sessions
        WHERE id = p_session_id AND owner_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'not_session_owner';
    END IF;

    UPDATE public.live_writing_responses
    SET grading_assignment_id = NULL,
        grading_submission_id = NULL
    WHERE session_id = p_session_id
      AND round_index = p_round_index
      AND participant_id = p_participant_id
      AND handed_in_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'text_not_found';
    END IF;
END;
$$;

revoke all on function public.clear_live_writing_grading_handoff(uuid, int, uuid) from public;
grant execute on function public.clear_live_writing_grading_handoff(uuid, int, uuid) to authenticated;

-- ── Join errors ──────────────────────────────────────────────────────────────

create or replace function public.live_writing_roster(p_code text)
RETURNS TABLE (student_id text, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
BEGIN
    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND OR v_session.join_code_expires_at < now() THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    -- The code is real, the session just is not taking students any more.
    IF v_session.status NOT IN ('lobby', 'writing') THEN
        RAISE EXCEPTION 'session_closed';
    END IF;

    RETURN QUERY
        SELECT s.id, coalesce(s.data ->> 'name', 'Student')
        FROM public.students s
        WHERE s.class_id = v_session.class_id
          AND s.owner_id = v_session.owner_id
          AND s.data ->> 'archivedAt' IS NULL
        ORDER BY lower(coalesce(s.data ->> 'name', 'Student'));
END;
$$;

create or replace function public.join_live_writing_session(p_code text, p_student_id text)
RETURNS TABLE (
    participant_id uuid,
    join_token text,
    title text,
    status text,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    scaffold_enabled boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
    v_name text;
    v_participant public.live_writing_participants;
    v_token text;
BEGIN
    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND OR v_session.join_code_expires_at < now() THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    IF v_session.status NOT IN ('lobby', 'writing') THEN
        RAISE EXCEPTION 'session_closed';
    END IF;

    IF v_session.status = 'writing' AND v_session.lock_after_start THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    SELECT coalesce(s.data ->> 'name', 'Student') INTO v_name
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.class_id = v_session.class_id
      AND s.owner_id = v_session.owner_id
      AND s.data ->> 'archivedAt' IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'student_not_in_class';
    END IF;

    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.live_writing_participants(session_id, student_id, display_name, join_token)
    VALUES (v_session.id, p_student_id, v_name, v_token)
    ON CONFLICT (session_id, student_id) DO UPDATE
        SET join_token = EXCLUDED.join_token,
            display_name = EXCLUDED.display_name,
            last_seen_at = now()
    RETURNING * INTO v_participant;

    RETURN QUERY SELECT
        v_participant.id,
        v_participant.join_token,
        v_session.title,
        v_session.status,
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.scaffold_enabled;
END;
$$;

create or replace function public.join_live_writing_portal(p_code text)
RETURNS TABLE (
    participant_id uuid,
    join_token text,
    title text,
    status text,
    current_round int,
    round_count int,
    minutes_per_round int,
    min_words int,
    max_words int,
    scaffold_enabled boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := public.live_writing_normalize_code(p_code);
    v_session public.live_writing_sessions;
    v_student_id text;
    v_name text;
    v_participant public.live_writing_participants;
    v_token text;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    PERFORM public.live_writing_rate_check(p_code, false);
    SELECT * INTO v_session FROM public.live_writing_sessions WHERE join_code = v_code;

    IF v_code = '' OR NOT FOUND OR v_session.join_code_expires_at < now() THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    IF v_session.status NOT IN ('lobby', 'writing') THEN
        RAISE EXCEPTION 'session_closed';
    END IF;

    IF v_session.status = 'writing' AND v_session.lock_after_start THEN
        PERFORM public.live_writing_rate_check(p_code, true);
        RAISE EXCEPTION 'invalid_code';
    END IF;

    IF NOT v_session.portal_join THEN
        RAISE EXCEPTION 'portal_join_disabled';
    END IF;

    SELECT s.id, coalesce(s.data ->> 'name', 'Student')
      INTO v_student_id, v_name
    FROM public.students s
    JOIN public.profiles p ON lower(s.data ->> 'email') = lower(p.email)
    WHERE p.id = auth.uid()
      AND s.class_id = v_session.class_id
      AND s.owner_id = v_session.owner_id
      AND s.data ->> 'archivedAt' IS NULL
      AND s.data ->> 'email' IS NOT NULL
      AND p.email IS NOT NULL
    ORDER BY s.id
    LIMIT 1;

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'student_not_in_class';
    END IF;

    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.live_writing_participants(session_id, student_id, display_name, join_token)
    VALUES (v_session.id, v_student_id, v_name, v_token)
    ON CONFLICT (session_id, student_id) DO UPDATE
        SET join_token = EXCLUDED.join_token,
            display_name = EXCLUDED.display_name,
            last_seen_at = now()
    RETURNING * INTO v_participant;

    RETURN QUERY SELECT
        v_participant.id,
        v_participant.join_token,
        v_session.title,
        v_session.status,
        v_session.current_round,
        v_session.round_count,
        v_session.minutes_per_round,
        v_session.min_words,
        v_session.max_words,
        v_session.scaffold_enabled;
END;
$$;
