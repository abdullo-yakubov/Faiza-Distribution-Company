# Architecture

The backend is organized into Domain, Application, Infrastructure and API projects under `backend/src`:

- `FaizaDistribution.Domain`
- `FaizaDistribution.Application`
- `FaizaDistribution.Infrastructure`
- `FaizaDistribution.Api`

The unit test project is under `backend/tests/FaizaDistribution.UnitTests`.

Domain entities and rules must remain independent from EF Core and ASP.NET Core. Application services depend on domain contracts and application interfaces. Infrastructure provides EF Core, PostgreSQL, external integrations and persistence implementations. The API exposes controllers/endpoints and composes dependency injection.
