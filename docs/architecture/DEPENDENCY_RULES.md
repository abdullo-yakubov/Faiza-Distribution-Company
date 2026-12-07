# Dependency rules

- Domain must not reference Application, Infrastructure or API projects.
- Application may reference Domain only for business contracts and models.
- Infrastructure may reference Application and Domain.
- API may reference Application and Infrastructure for composition and execution.
- The frontend must access backend functionality only through documented API contracts.
- Circular project references are prohibited.
