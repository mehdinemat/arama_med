# Domain modules

B06-01 contains infrastructure only. Register **no** stub routes returning success for business actions.

B06-03 through B06-06 will add identity, organization, patients, scheduling, care, communication and finance. Each module owns application use cases, domain invariants, explicit authorized DTO projections and repositories; shared technical ports live in platform. Follow the approved B02–B05 documents and do not expose tables directly.
