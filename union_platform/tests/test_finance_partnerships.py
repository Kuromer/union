from datetime import date, timedelta
from decimal import Decimal
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
import pytest
from apps.events.models import Event
from apps.partnerships.models import Partner


@pytest.mark.django_db
def test_finance_balance_void_and_over_budget(users, auth_client):
    pres = auth_client(users["president"])
    ev = Event.objects.create(
        title="Budgeted Event",
        start_datetime=timezone.now() + timedelta(days=5),
        end_datetime=timezone.now() + timedelta(days=6),
        budget_planned=Decimal("1000.00"),
        created_by=users["president"],
    )
    assert pres.post("/api/v1/finance/transactions/", {"type": "IN", "amount": "2000.00", "reason": "Sponsorship", "category": "SPONSORSHIP", "date": str(date.today())}, format="json").status_code == 201
    out_res = pres.post("/api/v1/finance/transactions/", {"type": "OUT", "amount": "1200.00", "reason": "Venue", "category": "VENUE", "date": str(date.today()), "event": str(ev.id)}, format="json")
    assert out_res.status_code == 201

    summary = pres.get("/api/v1/finance/summary").data
    assert summary["balance"] == 800.0

    by_ev = pres.get("/api/v1/finance/summary/by-event").data["results"][0]
    assert by_ev["is_over_budget"] is True

    # Void the OUT transaction -> balance returns to 2000
    assert pres.post(f"/api/v1/finance/transactions/{out_res.data['id']}/void/", {"void_reason": "Duplicate"}, format="json").status_code == 200
    assert pres.get("/api/v1/finance/summary").data["balance"] == 2000.0


@pytest.mark.django_db
def test_partnerships_contract_security_and_malicious_upload(users, auth_client):
    pres = auth_client(users["president"])
    member = auth_client(users["member_dev"])

    partner = Partner.objects.create(
        name="SecretPartner",
        start_date=date.today(),
        end_date=date.today() + timedelta(days=30),
        contact_person="Secret Contact",
        agreement_notes="Confidential Terms",
        created_by=users["president"],
    )

    # Member sees public fields only
    m_detail = member.get(f"/api/v1/partners/{partner.id}/")
    assert m_detail.status_code == 200
    assert "contact_person" not in m_detail.data
    assert "agreement_notes" not in m_detail.data

    # President uploads valid PDF contract
    valid_pdf = SimpleUploadedFile("contract.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n", content_type="application/pdf")
    up_res = pres.post(f"/api/v1/partners/{partner.id}/contract-files", {"title": "Page 1", "file": valid_pdf}, format="multipart")
    assert up_res.status_code == 201
    file_id = up_res.data["id"]

    # Member requesting contract list or download gets 404
    assert member.get(f"/api/v1/partners/{partner.id}/contract-files").status_code == 404
    assert member.get(f"/api/v1/partners/{partner.id}/contract-files/{file_id}/download").status_code == 404

    # Upload disguised EXE as .jpg must fail
    fake_jpg = SimpleUploadedFile("evil.jpg", b"MZ\x90\x00\x03\x00\x00\x00", content_type="image/jpeg")
    bad_up = pres.post(f"/api/v1/partners/{partner.id}/contract-files", {"title": "Evil", "file": fake_jpg}, format="multipart")
    assert bad_up.status_code == 400
