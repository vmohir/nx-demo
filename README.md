# nx-demo

An Nx monorepo demo: two apps, two Fleming domains as nested Nx projects, two shared libs.

## Packages

```mermaid
graph TD
    subgraph Apps
        fleming["@nx-demo/fleming"]
        florey["@nx-demo/florey"]
    end

    subgraph FlemingDomains["Fleming domains"]
        appointments["@nx-demo/fleming-appointments"]
        patients["@nx-demo/fleming-patients"]
    end

    subgraph Shared
        design["@nx-demo/design"]
        scripts["@nx-demo/scripts"]
    end

    fleming --> appointments
    fleming --> patients
    appointments --> patients

    fleming --> design
    fleming --> scripts
    appointments --> design
    appointments --> scripts
    patients --> design
    patients --> scripts
    florey --> design
    florey --> scripts
```

| Package | Path |
| --- | --- |
| `@nx-demo/fleming` | `apps/fleming` |
| `@nx-demo/florey` | `apps/florey` |
| `@nx-demo/fleming-appointments` | `apps/fleming/domains/appointments` |
| `@nx-demo/fleming-patients` | `apps/fleming/domains/patients` |
| `@nx-demo/design` | `packages/design` |
| `@nx-demo/scripts` | `packages/scripts` |
