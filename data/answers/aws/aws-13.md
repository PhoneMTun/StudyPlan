The stack detail page in the CloudFormation console has these tabs, and knowing what each one is *for* is more useful than reciting the list.

| Tab | Contents | What you use it for |
| --- | --- | --- |
| **Stack info** | Stack id, status, creation and update times, tags, IAM role, termination protection | Confirming status and identity at a glance |
| **Events** | A **chronological log** of every resource-level action and its status | **The debugging tab.** When a stack fails, this is where you go — find the *first* `CREATE_FAILED` and read its status reason |
| **Resources** | Every resource in the stack, with its **logical id**, **physical id**, type and status | Mapping a template's logical name to the actual AWS resource, and clicking straight through to it |
| **Outputs** | The values from the template's `Outputs` section, and whether each is exported | Retrieving endpoints, ARNs and URLs; checking what other stacks can import |
| **Parameters** | The parameter values this stack was deployed with | Verifying the environment was deployed with the configuration you intended |
| **Template** | The template as deployed, viewable as JSON/YAML or as a visual diagram | Confirming what is actually deployed versus what is in your repository |
| **Change sets** | Pending and historical change sets | **Previewing an update** before executing it — critically, whether a resource will be *replaced* |

Depending on the console version you may also see:

- **Stack actions / drift detection** — comparing the deployed reality against the template, to find manual changes made outside CloudFormation.
- **Git sync**, on newer consoles, for templates managed from a repository.

**The two tabs that matter most in practice**, and the ones to emphasise:

**Events**, because it is how you debug. The rule is that only the **first** failure matters — everything after it is a knock-on effect of the rollback. The status reason on that first event names the cause directly in most cases: an IAM permission, a name conflict, a quota, an invalid parameter.

**Change sets**, because it is how you avoid causing an incident. A change set shows, per resource, whether the update will **Modify** it in place or **Replace** it. Replacement means the old resource is deleted and a new one created — which for an RDS instance or an EBS volume means data loss and a new endpoint. Reviewing the change set before executing is the single most valuable CloudFormation habit, and it is why production updates should go through a change set rather than a direct `update-stack`.

**Resources** is the everyday utility tab: templates refer to resources by **logical id** (`OrderTable`), while AWS refers to them by **physical id** (`prod-orders-us-east-1`), and this tab is the mapping between the two.
