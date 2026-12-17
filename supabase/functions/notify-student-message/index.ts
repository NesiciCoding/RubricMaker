// Edge Function: notify-student-message
// Called by the frontend after a teacher sends/replies to a student message.
// Sends an email notification to the student (if email is stored and SMTP is configured).
// Silently no-ops when student has no email or when SMTP is not set up.
//
// Unlike notify-student-graded, this looks up the student's email from the jsonb `data`
// column (students.email/name are not real top-level columns) and scopes the lookup to
// the calling teacher's own roster (owner_id = caller), so one teacher can't use this to
// probe another teacher's student records.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { renderMessageEmail } from '../_shared/notificationEmails.ts';
import { isValidEmailAddress } from '../_shared/smtp.ts';
import { appLink, sendEmail } from '../_deno/mail.ts';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...CORS, 'Content-Type': 'application/json' },
    });
}

serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

    // Verify teacher JWT
    const {
        data: { user },
        error: authErr,
    } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (authErr || !user) return json({ error: 'Invalid token' }, 401);

    let body: {
        studentId?: string;
        contextLabel?: string;
        bodyPreview?: string;
        portalUrl?: string;
    };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Invalid request body' }, 400);
    }

    const { studentId, contextLabel, bodyPreview, portalUrl } = body;
    if (!studentId) {
        return json({ error: 'studentId is required' }, 400);
    }

    // Look up the student's email, scoped to this teacher's own roster.
    const { data: studentRow } = await supabase
        .from('students')
        .select('data')
        .eq('id', studentId)
        .eq('owner_id', user.id)
        .single();

    const studentData = (studentRow?.data ?? {}) as { email?: unknown; name?: unknown };
    const email = typeof studentData.email === 'string' ? studentData.email.trim() : '';
    if (!email || !isValidEmailAddress(email)) {
        // No email stored (or student not owned by this teacher) — silently skip
        return json({ skipped: true, reason: 'no_email' });
    }

    const { data: teacher } = await supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle();

    const rendered = renderMessageEmail({
        studentName: typeof studentData.name === 'string' ? studentData.name : undefined,
        teacherName: teacher?.display_name,
        contextLabel,
        bodyPreview,
        portalUrl: appLink(`/portal/${encodeURIComponent(studentId)}`) ?? portalUrl,
    });
    const result = await sendEmail({ to: email, ...rendered });
    if (!result.sent) return json({ skipped: true, reason: result.reason });
    return json({ sent: true });
});
