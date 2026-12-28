#!/usr/bin/env python3
"""Static B05 checks; does NOT execute PostgreSQL, OAS full lint or security tests.
Run from any cwd: python docs/backend/contracts/validate_b05.py
Optional dependency jsonschema (2020-12 + format checker) required for DTO checks.
"""
from pathlib import Path
import csv
import json
import re
from collections import Counter
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent
DOCS = ROOT.parent
def tsv(name):
    with (ROOT / name).open() as f:
        return list(csv.DictReader(f, delimiter="\t"))
def uniq(vals, label):
    dup = [x for x,c in Counter(vals).items() if c > 1]
    assert not dup, (label, dup)
def lookup(doc, pointer):
    assert pointer.startswith("#/"), ("external unresolved ref", pointer)
    for k in pointer[2:].split("/"):
        doc = doc[k.replace("~1","/").replace("~0","~")]
    return doc
def walk(v):
    if isinstance(v, dict):
        if "$ref" in v:
            yield v["$ref"]
        for x in v.values():
            yield from walk(x)
    elif isinstance(v, list):
        for x in v:
            yield from walk(x)
spec = json.loads((ROOT / "openapi.json").read_text())
assert spec["openapi"] == "3.1.0"
for pointer in walk(spec):
    lookup(spec, pointer)
schemas = spec["components"]["schemas"]
for name, schema in schemas.items():
    Draft202012Validator.check_schema(schema)
    if schema.get("type") == "object":
        assert schema.get("additionalProperties") is False, name
        assert set(schema.get("required",[])) <= set(schema.get("properties",{})), name

ops = {}
for path, methods in spec["paths"].items():
    assert path.startswith("/")
    for method, op in methods.items():
        key = op["operationId"]
        assert key not in ops, key
        ops[key] = (method.upper(),path,op)
        expected = set(re.findall(r"\{(\w+)\}",path))
        actual = {p["name"] for p in op["parameters"] if p["in"]=="path" and p["required"]}
        assert expected==actual, (key,expected,actual)
        uniq([(p["in"],p["name"]) for p in op["parameters"]],key)
        assert "200" in op["responses"] and "409" in op["responses"] and "401" in op["responses"]
        assert op["x-phase"] in {"P0","P1-disabled","policy-gated"}
        if op.get("requestBody"):
            assert method not in ("get","head"),key
        if op.get("security") == []:
            assert path.startswith("/auth/") and not path.startswith("/auth/step-up"),key

# All 83 source actions represented, disabled action not exposed.
source_actions={}
for line in (DOCS / "B03-AUTHORIZATION.md").read_text().splitlines():
    if line.startswith("| `"):
        cells=[c.strip() for c in line.strip("|").split("|")]
        if len(cells)==9:
            source_actions[cells[0].strip("`")]=dict(zip("PGTRMFO",cells[1:8]))
assert len(source_actions)==83
action_map=tsv("api-action-map.tsv")
uniq([r["operation_id"] for r in action_map],"action map")
assert set(source_actions) <= {r["action_id"] for r in action_map}
assert set(ops)=={r["operation_id"] for r in action_map if r["operation_id"]!="UNAVAILABLE"}
for r in action_map:
    if r["operation_id"]=="UNAVAILABLE":
        assert r["action_id"]=="finance.cash.reopen" and r["phase"]=="not-P0"
        continue
    method,path,op=ops[r["operation_id"]]
    assert (method,path,op["x-action-id"],op["x-phase"]) == (r["method"],r["path"],r["action_id"],r["phase"]),r
    if r["action_id"] in source_actions:
        assert op["x-role-gates"]==source_actions[r["action_id"]],r

# SQL structural checks only. Split CREATE TABLE body by top-level commas.
sql=(ROOT / "schema.sql").read_text()
def split_top(s):
    out=[]; start=0; depth=0; quoted=False
    for i,c in enumerate(s):
        if c=="'": quoted=not quoted
        if not quoted:
            if c=="(":depth+=1
            if c==")":depth-=1
            if c=="," and depth==0:
                out.append(s[start:i].strip());start=i+1
    assert depth==0 and not quoted
    return out+[s[start:].strip()]
tables={}
for name,body in re.findall(r"CREATE TABLE (\w+) \((.*?)\n\);",sql,re.S):
    assert name not in tables
    cols={}; unique=set(); fks=[]
    for part in split_top(body):
        if part.startswith("FOREIGN KEY"):
            hit=re.match(r"FOREIGN KEY\(([^)]+)\) REFERENCES (\w+)\(([^)]+)\)",part)
            assert hit,(name,part)
            fks.append(hit.groups())
        elif part.startswith(("UNIQUE", "PRIMARY KEY")):
            hit=re.search(r"\(([^)]+)\)",part)
            assert hit
            unique.add(tuple(x.strip() for x in hit.group(1).split(",")))
        elif not part.startswith(("CHECK","EXCLUDE","CONSTRAINT")):
            col=part.split()[0];assert col not in cols,(name,col);cols[col]=part
            if "PRIMARY KEY" in part or re.search(r"\bUNIQUE\b",part):unique.add((col,))
            hit=re.search(r"REFERENCES (\w+)\(([^)]+)\)",part)
            if hit:fks.append((col,hit.group(1),hit.group(2)))
    tables[name]=(cols,unique,fks)
for name, cols, dest, destcols in re.findall(r"ALTER TABLE (\w+) ADD (?:CONSTRAINT \w+ )?FOREIGN KEY\(([^)]+)\) REFERENCES (\w+)\(([^)]+)\)",sql):
    tables[name][2].append((cols,dest,destcols))
for name,(cols,unique,fks) in tables.items():
    assert (name in re.findall(r"ALTER TABLE (\w+) ENABLE ROW LEVEL SECURITY",sql)) and (name in re.findall(r"ALTER TABLE (\w+) FORCE ROW LEVEL SECURITY",sql)),name
    for k in unique:assert set(k)<=set(cols),(name,k)
    for locals_, dest, remote in fks:
        local=tuple(x.strip() for x in locals_.split(","))
        remote=tuple(x.strip() for x in remote.split(","))
        assert set(local)<=set(cols) and dest in tables,(name,local,dest)
        assert remote in tables[dest][1] and len(remote)==len(local),(name,local,dest,remote)
schema_map=tsv("schema-map.tsv")
assert set(tables)=={x["table"] for x in schema_map}
uniq([x["table"] for x in schema_map],"schema map")
# B03 named entities (AgeSnapshot mapped into patient_record).
entities = []
for line in (DOCS / "B03-DOMAIN.md").read_text().splitlines():
    m=re.match(r"\| `([A-Za-z][A-Za-z0-9]+)` \|",line)
    if m:entities.append(m.group(1))
assert all(any(re.search(r"\b"+re.escape(e)+r"\b",x["concept"]) for x in schema_map) for e in entities), [e for e in entities if not any(re.search(r"\b"+re.escape(e)+r"\b",x["concept"]) for x in schema_map)]

acceptance=tsv("acceptance-map.tsv")
assert {r["acceptance_id"] for r in acceptance}=={f"AT-{i:02}" for i in range(1,56)}
uniq([r["acceptance_id"] for r in acceptance],"AT")
source_at={}
for line in (DOCS / "B02-ACCEPTANCE.md").read_text().splitlines():
    if line.startswith("| AT-"):
        c=[x.strip() for x in line.strip("|").split("|")]
        source_at[c[0]]=c[1:4]
for r in acceptance:
    assert [r["requirements"],r["scenario"],r["expected"]]==source_at[r["acceptance_id"]],r["acceptance_id"]
    assert set(r["action_ids"].split(",")) <= {x["action_id"] for x in action_map}
    assert set(r["tables"].split(",")) <= set(tables)
    assert r["status"]=="planned"
matrix=tsv("authorization-tests.tsv")
assert len(matrix)==83*7 and {(r["action_id"],r["role"]) for r in matrix}=={(a,k) for a in source_actions for k in "PGTRMFO"}
assert all(source_actions[r["action_id"]][r["role"]]==r["gate"] for r in matrix)

# Example DTO checks with actual JSON Schema validator; format checker for dates/UUIDs.
def check(name,value,valid=True):
    wrapper={"$schema":"https://json-schema.org/draft/2020-12/schema","$ref":"#/components/schemas/"+name,"components":spec["components"]}
    errors=list(Draft202012Validator(wrapper,format_checker=FormatChecker()).iter_errors(value))
    assert (not errors)==valid,(name,[e.message for e in errors])
ident=lambda i:f"10000000-0000-4000-8000-{i:012d}"
booking={"siteId":ident(3),"recordId":ident(4),"practitionerId":ident(5),"serviceId":ident(6),"slot":{"localDate":"2027-01-03","localTime":"09:00","timezone":"Asia/Tehran","startsAt":"2027-01-03T05:30:00Z","durationMinutes":45},"recurrence":{"kind":"weekly","count":4}}
check("post_appointmentsInput",booking)
check("post_appointmentsInput",dict(booking,actorAccountId=ident(10)),False)
check("post_appointmentsInput",dict(booking,recurrence={"kind":"weekly","count":13}),False)
check("post_occurrences_occurrenceId_outcomesInput",{"result":"assisted"})
check("post_occurrences_occurrenceId_outcomesInput",{"result":"missing"},False)
check("post_charges_chargeId_paymentsInput",{"businessDate":"2027-01-03","amount":{"amountMinor":"200000","currencyCode":"IRR"},"method":"cash"})
check("Money",{"amountMinor":200000,"currencyCode":"IRR"},False)
check("NoteShared",{"kind":"shared","shareId":ident(10),"sharedExcerpt":"synthetic","version":1,"authorLabel":"Demo","recordedAt":"2027-01-03T05:30:00Z"})
check("NoteShared",{"kind":"shared","shareId":ident(10),"sharedExcerpt":"synthetic","version":1,"authorLabel":"Demo","recordedAt":"2027-01-03T05:30:00Z","body":"private"},False)
print(f"PASS static: {len(tables)} tables, {len(entities)} source entities, all FK targets/unique keys and RLS declarations; {len(spec['paths'])} paths, {len(ops)} operations, {len(schemas)} JSON schemas; {len(source_actions)} actions, {len(acceptance)} AT rows, {len(matrix)} role cases; 9 DTO examples.")
print("NOT RUN: PostgreSQL DDL execution, SQL/role/policy runtime, full OAS lint, generated client, API integration, race/security/load/restore tests.")
