# Database ER Diagram — IRON HOUSE FITNESS

```mermaid
erDiagram
  Tenant ||--|| GymSettings : has
  Tenant ||--o{ User : owns
  Tenant ||--o{ Member : owns
  Tenant ||--o{ Trainer : owns
  Tenant ||--o{ MembershipPlan : offers
  Tenant ||--o{ Membership : tracks
  Tenant ||--o{ AttendanceSession : records
  Tenant ||--o{ Payment : collects
  Tenant ||--o{ Expense : records

  User ||--o{ Session : authenticates
  User ||--o| Member : links
  User ||--o| Trainer : links

  Trainer ||--o{ Member : coaches
  Trainer ||--o{ PtEnrollment : delivers
  Trainer ||--o{ WorkoutPlan : authors
  Trainer ||--o{ DietPlan : authors

  Member ||--o{ Membership : holds
  Member ||--|| MembershipCard : carries
  Member ||--o{ AttendanceSession : checks_in
  Member ||--o{ PtEnrollment : enrolls
  Member ||--o{ Payment : pays
  Member ||--o{ WorkoutPlan : follows
  Member ||--o{ DietPlan : follows
  Member ||--o{ ProgressMeasurement : logs

  MembershipPlan ||--o{ Membership : defines
  Membership ||--o{ Payment : settled_by

  PtPackage ||--o{ PtEnrollment : defines
  PtEnrollment ||--o{ Payment : settled_by

  WorkoutPlan ||--o{ WorkoutDay : contains
  WorkoutDay ||--o{ WorkoutExercise : contains

  DietPlan ||--o{ DietMeal : contains
  DietMeal ||--o{ DietFoodItem : contains
```
