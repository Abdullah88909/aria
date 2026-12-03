"""Print only access diagnostics; never credentials or contact records."""
import json
import os
import urllib.request
import urllib.error

# The runner injects the credential directly; it is never displayed or saved.
credential = os.environ["ARIA_APOLLO_API_KEY"]

def check(label, path, body=None):
    # People search is zero-credit; do not call company or email enrichment.
    request = urllib.request.Request(
        "https://api.apollo.io/api/v1/" + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"x-api-key": credential, "Content-Type": "application/json"},
    )
    try:
        response = urllib.request.urlopen(request, timeout=20)
    except urllib.error.HTTPError as error:
        response = error
    # Parse in memory and allow only diagnostic fields into the log.
    raw = response.read()
    try:
        data = json.loads(raw)
    except ValueError:
        data = {}
    details = data.get("error_details") or {}
    report = {"check": label, "http_status": response.code}
    for key in ("healthy", "is_logged_in"):
        if isinstance(data.get(key), bool):
            report[key] = data[key]
    # Redact the credential defensively even in provider-supplied errors.
    for key, value in {"code": details.get("code"), "message": details.get("message") or data.get("error") or data.get("message")}.items():
        if response.code != 200 and isinstance(value, str):
            report[key] = value.replace(credential, "[REDACTED]")[:1500]
    print(json.dumps(report))

check("authentication", "auth/health")
check("people_search", "mixed_people/api_search", {
    "q_organization_domains_list": ["chartahealth.com"],
    "person_titles": ["founder", "CEO", "chief executive officer"],
    "include_similar_titles": False, "page": 1, "per_page": 1,
})
