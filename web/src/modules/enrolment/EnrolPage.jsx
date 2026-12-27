import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { date as fmtDate, label, rupees } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, Pagination, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';
import SignaturePad from './SignaturePad.jsx';

// Trial went well -> enrol without typing the details again: name and phone
// come from the enquiry; ID and signature are collected once here.
export default function EnrolPage() {
  const { enquiryId } = useParams();
  const navigate = useNavigate();
  const [enqQ, setEnqQ] = useState('');
  const [enqPage, setEnqPage] = useState(1);
  const enqSearch = useDebouncedValue(enqQ).trim();
  const enquiries = useAsync(
    (signal) =>
      enquiryId
        ? Promise.resolve(null)
        : api.get('/enquiries', { stageGroup: 'OPEN', q: enqSearch || undefined, page: enqPage, pageSize: 15 }, { signal }),
    [enquiryId, enqSearch, enqPage]
  );
  const singleEnquiry = useAsync(
    (signal) => (enquiryId ? api.get(`/enquiries/${enquiryId}`, undefined, { signal }) : Promise.resolve(null)),
    [enquiryId]
  );
  const courses = useAsync((signal) => api.get('/courses', undefined, { signal }), []);
  const [form, setForm] = useState({
    courseCode: 'CAR_LIC', dob: '', gender: 'M', address: '', wantsWomanInstructor: false, parentCanView: false,
    consentAccepted: false, dlNumber: '', guardian: { fullName: '', phone: '', relation: 'FATHER' },
  });
  const [signature, setSignature] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const [result, setResult] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setGuardian = (k) => (e) => setForm({ ...form, guardian: { ...form.guardian, [k]: e.target.value } });

  const enquiry = singleEnquiry.data;
  const course = courses.data?.find((c) => c.code === form.courseCode);

  useEffect(() => {
    if (enquiry) setForm((f) => ({ ...f, wantsWomanInstructor: enquiry.wants_woman_instructor, courseCode: enquiry.vehicle_wanted === 'SCOOTER' ? 'TW' : f.courseCode }));
  }, [enquiry?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Asks again for each new date of birth and cancels the previous question,
  // so an older answer can never replace a newer one.
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.dob)) {
      setEligibility(null);
      return undefined;
    }
    const controller = new AbortController();
    api.get('/eligibility', { dob: form.dob }, { signal: controller.signal }).then(setEligibility, () => {
      if (!controller.signal.aborted) setEligibility(null);
    });
    return () => controller.abort();
  }, [form.dob]);

  const submit = useSubmit(async () => {
    const needsGuardian = eligibility?.needsGuardian;
    const body = {
      enquiryId: Number(enquiryId),
      courseCode: form.courseCode,
      dob: form.dob,
      gender: form.gender,
      address: form.address,
      wantsWomanInstructor: form.wantsWomanInstructor,
      parentCanView: form.parentCanView,
      consentAccepted: form.consentAccepted,
      signaturePng: signature ?? '',
      dlNumber: form.courseCode === 'REFRESHER' ? form.dlNumber : undefined,
      guardian: needsGuardian || form.guardian.fullName ? form.guardian : undefined,
    };
    setResult(await api.post('/enrolments', body));
  });

  if (!enquiryId) {
    return (
      <Page title="Enrol a learner" subtitle="Pick the enquiry to enrol.">
        <Card
          title="Open enquiries"
          actions={
            <input
              type="search"
              placeholder="Search name or phone"
              aria-label="Search open enquiries"
              value={enqQ}
              onChange={(e) => { setEnqQ(e.target.value); setEnqPage(1); }}
            />
          }
        >
          <Loading state={enquiries}>
            {(res) => {
              const list = res?.items ?? res ?? [];
              return list.length ? (
                <div className="stack">
                  <ul className="link-list">
                    {list.map((e) => (
                      <li key={e.id}><Link to={`/enrol/${e.id}`}>{e.full_name}</Link> <span className="muted small">({e.phone})</span> <Badge>{label(e.stage)}</Badge></li>
                    ))}
                  </ul>
                  {res?.total != null && <Pagination {...res} onPage={setEnqPage} />}
                </div>
              ) : (
                <Empty>No open enquiries match.</Empty>
              );
            }}
          </Loading>
        </Card>
      </Page>
    );
  }

  if (result) {
    return (
      <Page title="Enrolled">
        <Alert tone="success">
          {enquiry?.full_name} is enrolled in {course?.name}. Welcome SMS queued.
          {eligibility && !eligibility.eligibleNow && ` Learner's licence can be applied from ${fmtDate(eligibility.llEligibleFrom)}.`}
        </Alert>
        <Card title="What was saved">
          <p>Signed form fingerprint (SHA-256): <code className="small">{result.formSha256}</code></p>
          <div className="row">
            {result.invoiceId && <Button onClick={() => navigate(`/invoices/${result.invoiceId}`)}>Open invoice</Button>}
            <Button variant="secondary" onClick={() => navigate('/book')}>Book first lesson</Button>
          </div>
        </Card>
      </Page>
    );
  }

  return (
    <Page title={`Enrol ${enquiry?.full_name ?? ''}`} subtitle={enquiry ? `${enquiry.phone} · came via ${label(enquiry.source)}` : ''}>
      <div className="grid grid-2">
        <Card title="Course and details">
          <Loading state={courses}>
            {(list) => (
              <Field label="Course" error={submit.fields.courseCode}>
                <select value={form.courseCode} onChange={set('courseCode')}>
                  {list.map((c) => (
                    <option key={c.code} value={c.code}>{c.name} · {rupees(c.price_paise)}{c.priced_per_lesson ? ' per lesson' : ''}</option>
                  ))}
                </select>
              </Field>
            )}
          </Loading>
          <div className="form-grid">
            <Field label="Date of birth" error={submit.fields.dob}><input type="date" value={form.dob} onChange={set('dob')} /></Field>
            <Field label="Gender" error={submit.fields.gender}>
              <select value={form.gender} onChange={set('gender')}><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option></select>
            </Field>
          </div>
          {eligibility && (
            <Alert tone={eligibility.eligibleNow ? 'success' : 'warn'}>
              Age {eligibility.age}.{' '}
              {eligibility.eligibleNow ? 'Old enough for a learner\'s licence.' : `Learner's licence possible from ${fmtDate(eligibility.llEligibleFrom)}.`}
              {eligibility.needsGuardian && ' Under 18: a parent or guardian must sign too.'}
              {eligibility.needsMedicalCertificate && ' 40 or older: medical certificate (Form 1A) needed, LL test at the RTO.'}
            </Alert>
          )}
          <Field label="Address (as on ID proof)" error={submit.fields.address}><textarea rows={2} value={form.address} onChange={set('address')} placeholder="House no., street, area, city, PIN code" /></Field>
          {form.courseCode === 'REFRESHER' && (
            <Field label="Driving licence number" error={submit.fields.dlNumber} hint="e.g. MH1220110012345"><input value={form.dlNumber} onChange={set('dlNumber')} placeholder="e.g. MH1220110012345" /></Field>
          )}
          <label className="check"><input type="checkbox" checked={form.wantsWomanInstructor} onChange={set('wantsWomanInstructor')} /> Wants a woman instructor</label>
        </Card>

        <Card title="Parent or guardian">
          <p className="muted small">Required under 18. Optional otherwise (for example, the parent paying the fees).</p>
          <div className="form-grid">
            <Field label="Name" error={submit.fields.guardian}><input value={form.guardian.fullName} onChange={setGuardian('fullName')} placeholder="Parent or guardian full name" /></Field>
            <Field label="Mobile"><input value={form.guardian.phone} onChange={setGuardian('phone')} placeholder="10-digit mobile number" inputMode="tel" /></Field>
            <Field label="Relation">
              <select value={form.guardian.relation} onChange={setGuardian('relation')}>
                {['FATHER', 'MOTHER', 'GUARDIAN', 'SPOUSE', 'OTHER'].map((r) => <option key={r} value={r}>{label(r)}</option>)}
              </select>
            </Field>
          </div>
          <label className="check">
            <input type="checkbox" checked={form.parentCanView} onChange={set('parentCanView')} />
            The learner agrees that the parent may see lesson progress
          </label>
        </Card>
      </div>

      <Card title="Consent and signature">
        <p className="small">
          I confirm the details above are correct. FirstGear stores my ID proof, photo and signature only to run my course
          and my licence application. Lessons cancelled less than 3 hours before the start count as used. Extra lessons after the
          course are charged at {course ? rupees(course.extra_lesson_price_paise) : '₹450'} + GST each.
        </p>
        <label className="check"><input type="checkbox" checked={form.consentAccepted} onChange={set('consentAccepted')} /> I agree</label>
        {submit.fields.consentAccepted && <small className="error-text">{submit.fields.consentAccepted[0]}</small>}
        {/* Not inside a <label>: a label would forward clicks to the Clear button. */}
        <div className={`field ${submit.fields.signaturePng ? 'has-error' : ''}`}>
          <span className="field-label">Sign here with your finger</span>
          <SignaturePad onChange={setSignature} />
          {submit.fields.signaturePng && <small className="error-text">{submit.fields.signaturePng[0]}</small>}
        </div>
        <ErrorBox error={submit.error} />
        <div><Button busy={submit.busy} onClick={() => submit.submit()}>Enrol and create invoice</Button></div>
      </Card>
    </Page>
  );
}
