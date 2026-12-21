<h1 align="center">Vehicle Service Booking System Design</h1>

<p align="center">
  <strong>Keyloop Technical Assessment</strong><br>
  Scenario A · The Unified Service Scheduler
</p>

<p align="center">
  <strong>Thinh Phat Mai</strong><br>
  <em>December 2026</em>
</p>

![3D illustration of a vehicle service appointment at a garage](assets/smart-garage_car.gif)

**Contents**

1. [Problem, scope, and assumptions](#problem-scope-and-assumptions)
2. [Architecture and component responsibilities](#architecture-and-component-responsibilities)
3. [Data flows](#data-flows)
4. [Data model and prevention of overlapping bookings](#data-model-and-prevention-of-overlapping-bookings)
5. [Technology choices](#technology-choices)
6. [Observability, performance, and reliability](#observability-performance-and-reliability)
7. [GenAI in the design process](#genai-in-the-design-process)

<a id="problem-scope-and-assumptions"></a>

## 1. Problem, scope, and assumptions

### 1.1. Problem

Scenario A (*The Unified Service Scheduler*) calls for a system that replaces manual vehicle service booking at dealerships. To accept a booking, the system must find both a service bay and a qualified technician at the requested dealership for the full duration of the service. [Keyloop assessment brief, pages 1–2](../../Keyloop%20Coding%20Challange.pdf)

1. **Accept a booking request.** The user selects the vehicle, service type, dealership, and preferred start time.
2. **Check availability before accepting the booking.** At the selected dealership, the system checks that a service bay and a qualified technician are both free for the entire appointment window.
3. **Persist the appointment.** A successful booking is stored with the customer, vehicle, assigned bay, and assigned technician.

### 1.2. Implementation scope

- **Core booking flow.** Customers can book directly through the REST API. The backend validates the request, assigns resources, and stores the appointment. If the chosen slot is unavailable, the API explains why.
- **Supporting flows.** Customers can register, sign in, browse dealerships and service types, and cancel their own appointments under the booking rules. Assigned technicians can record when service starts and ends.
- **Administrators.** An administrator can close an appointment at any dealership if the technician started it and left it open. Closing releases the bay, technician, and vehicle. The backend logs the administrator's ID.
- **Mock client.** cURL examples and Swagger UI/OpenAPI provide ways to exercise the booking flow directly through the API.
- **Future extensions.** Staff-assisted booking, suggestions for the next available slot, and individual technician schedules.

### 1.3. Assumptions and business decisions

| No. | Question left open by the brief | Rule used in this assessment |
| ---: | --- | --- |
| 1 | Who can book, and how is the vehicle identified? | Customers sign in to book under their own accounts. The system uses a normalized Vietnamese license plate to identify the vehicle and check for overlaps across dealerships. Vehicle ownership verification is outside the assessment scope. A customer can book different vehicles at the same time if resources are available. |
| 2 | How is the duration determined? | Each service type has a standard duration in minutes for all vehicle models in scope. The backend calculates the end time from the requested start and stores both timestamps. Changes to the catalog duration apply to new bookings. |
| 3 | Which resources are eligible? | Each bay at the selected dealership supports every service in the sample catalog. The technician must belong to that dealership and be qualified for the requested service type. That qualification applies to all vehicle models in scope. |
| 4 | How does the system assign resources when several are available? | The backend randomly selects one available bay and one qualified technician who are both free for the entire appointment window. Technician level is descriptive. |
| 5 | When can a customer book? | All workshops open from 07:30 to 17:00, Monday through Saturday, in the `Asia/Ho_Chi_Minh` time zone. The entire appointment must fit within opening hours. The requested start must be in the future and at most 90 days after the request. |
| 6 | When do two appointments conflict? | Back-to-back appointments may meet at the same timestamp. Reservations for the same bay, technician, or vehicle must have disjoint time windows. Early completion releases the remaining time for all three. |
| 7 | When can a customer cancel? | Customers can cancel their own appointments before the scheduled end, provided service has yet to start. This includes the time after the scheduled start. The backend keeps the canceled record and immediately releases the bay, technician, and vehicle. |

<a id="architecture-and-component-responsibilities"></a>

## 2. Architecture and component responsibilities

### 2.1. System overview

Customers, technicians, and administrators use the same REST API. One backend application groups the account and authentication, catalog, and appointment functions. They share a database so that booking requests at any dealership can be checked against existing appointments.

```mermaid
flowchart LR
    client["Client"]
    db[("Database")]

    subgraph backend["Booking backend · one application"]
        api["REST API"]
        auth["Accounts and authentication"]
        catalog["Catalog"]
        booking["Appointments"]

        api --> auth
        api --> catalog
        api --> booking
    end

    client -->|"HTTP · JSON"| api
    auth --> db
    catalog --> db
    booking --> db
```

The backend determines which bays and technicians are eligible for the requested time. Database constraints prevent overlapping appointments for the same bay, technician, or vehicle. The API reports a successful booking after the transaction commits.

### 2.2. Component responsibilities

| No. | Component | Responsibility |
| ---: | --- | --- |
| 1 | Client | Sends API requests and displays results. When booking, it supplies the vehicle, service type, dealership, and preferred start time. |
| 2 | REST API | Accepts HTTP requests, routes them to the appropriate function, and returns results to the client. |
| 3 | Accounts and authentication | Registers customers, authenticates users, and issues tokens carrying identity and roles so the API can check access. |
| 4 | Catalog | Lists dealerships and service types, including standard durations, for customers to choose from when booking. |
| 5 | Appointments | Checks availability, assigns a bay and technician, creates appointments, and handles cancellations, starts, and completions according to the caller's permissions. |
| 6 | Database | Stores accounts, catalog entries, workshop resources, and appointments. Executes transactions and enforces overlap constraints during concurrent writes. |

### 2.3. Internal backend architecture

The three functional areas in Section 2.1 share the same layers for HTTP handling, business logic, and data access. The diagram shows a valid request that needs database access. Steps 1–7 follow the request, and steps 8–14 follow the response.

```mermaid
flowchart LR
    client(["Client"]):::external

    subgraph backend["Booking backend"]
        direction LR
        subgraph http["HTTP handling"]
            direction TB
            route["Route"]:::layer
            middleware["Middleware"]:::layer
            controller["Controller"]:::layer
            route -->|"2"| middleware
            middleware -->|"3"| controller
            controller -->|"12"| middleware
            middleware -->|"13"| route
        end

        service["Service<br/>Business rules<br/>Transaction control"]:::core

        subgraph data["Data access"]
            direction TB
            model["Model"]:::layer
            connection["Database connection"]:::layer
            model -->|"6"| connection
            connection -->|"9"| model
        end

        http -->|"4"| service
        service -->|"5"| data
        data -->|"10"| service
        service -->|"11"| http
    end

    db[("Database")]:::external
    client -->|"1 · HTTP request"| http
    data -->|"7 · Database command"| db
    db -->|"8 · Result"| data
    http -->|"14 · HTTP response"| client

    classDef external fill:#f8fafc,color:#1e293b,stroke:#64748b
    classDef layer fill:#fff,color:#1e293b,stroke:#94a3b8
    classDef core fill:#dff3ee,color:#114a3c,stroke:#408775
    style backend fill:#edf3f8,color:#1e293b,stroke:#94a3b8
    style http fill:#f8fafc,color:#1e293b,stroke:#cbd5e1
    style data fill:#f8fafc,color:#1e293b,stroke:#cbd5e1
```

| No. | Component | Steps | Responsibilities and data |
| ---: | --- | --- | --- |
| 1 | Client | 1, 14 | **Step 1:** Sends the HTTP method, path, input, and an access token for protected operations.<br/>**Step 14:** Reads the status code and JSON body to display the appointment or an error. |
| 2 | Route | 1–2, 13–14 | **Steps 1–2:** Matches the method and path to the appropriate handler chain. For example, creating an appointment requires a customer role check.<br/>**Steps 13–14:** The controller's response reaches the client over the HTTP connection. |
| 3 | Middleware | 2–3, 12–13 | **Step 2:** Validates the token and checks roles for protected routes. Validates and normalizes input according to the route's rules, such as normalizing a license plate during booking.<br/>**Step 3:** Passes validated input and authenticated identity to the controller.<br/>**Steps 12–13:** Represent the return path. Request logging can read the response status when the response finishes. |
| 4 | Controller | 3–4, 11–12 | **Steps 3–4:** Reads validated input and user identity from the request context, then calls the corresponding business operation.<br/>**Steps 11–12:** Builds the HTTP response from the service result. A successful booking returns `201` with the stored appointment and assigned resources. |
| 5 | Service | 4–5, 10–11 | **Steps 4–5:** Applies business rules and requests data from models. During booking, the service calculates the end time, checks workshop hours, and opens a transaction to acquire the dealership lock.<br/>**Step 10:** Uses model results to check conflicts, select a bay and technician, and request the appointment write.<br/>**Step 11:** Returns the business result after the booking transaction commits. |
| 6 | Model | 5–6, 9–10 | **Steps 5–6:** Translates service operations into queries or writes and uses the supplied transaction where applicable. For example, it finds technicians by dealership and qualification and reads potentially overlapping appointments.<br/>**Steps 9–10:** Returns the retrieved records or write result to the service. |
| 7 | Database connection | 6–9 | **Steps 6–7:** Sends queries and writes over a connection managed by the application.<br/>**Steps 8–9:** Returns data, write results, or database errors to the model. |
| 8 | Database | 7–8 | **Step 7:** Executes queries and writes. When storing an appointment, it enforces overlap constraints for bays, technicians, and vehicles.<br/>**Step 8:** Returns query results, write results, or a constraint error. |

Steps 12–14 show how the HTTP response travels back after the controller sends it. Authentication and input validation run on the request path. If a check fails, the backend returns the corresponding error at that stage.

<a id="data-flows"></a>

## 3. Data flows

### 3.1. Appointment flows

Customers **book or cancel appointments**. Assigned technicians **start or complete jobs**. An administrator can **close a job that has started** if the technician has left it open.

```mermaid
stateDiagram-v2
    direction LR
    state "Booked" as booked
    state "In progress" as started
    state "Completed" as completed
    state "Canceled" as canceled

    [*] --> booked: Customer books successfully
    booked --> started: Technician starts the job
    started --> completed: Technician or administrator completes the job
    booked --> canceled: Customer cancels before service starts
```

#### 3.1.1. Book an appointment

**A customer books vehicle service through `POST /api/appointments`.**

1. **Choose a slot.** The customer supplies the license plate, service type, dealership, and preferred start time. The HTTP request carries a token that identifies the customer.
2. **Calculate the appointment window.** The backend reads the standard duration from the service catalog, calculates the end time, and checks that the entire appointment fits within opening hours.
3. **Check booking conditions.** The vehicle must be **free of overlapping appointments at every dealership**. At the selected dealership, **a service bay and a qualified technician must both be free for the entire window**.
4. **Assign resources and save.** In a transaction, the backend chooses one eligible bay and one eligible technician and stores the appointment with those assignments.

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as REST API
    participant Booking as Appointment service
    participant DB as Database

    Customer->>API: Send booking request with access token
    API->>API: Authenticate and check role and input
    API->>Booking: Pass request and customer identity
    Booking->>DB: Look up customer profile, dealership, and service
    DB-->>Booking: Return records for validation
    Booking->>Booking: Calculate end time and check opening hours

    alt Request is valid and dealership can provide the service
        Booking->>DB: Open transaction and acquire dealership lock
        Booking->>DB: Check vehicle overlaps and read schedules for eligible resources
        DB-->>Booking: Return conflict check and schedules
        alt Vehicle has an overlap or resources are unavailable
            Booking->>DB: Roll back transaction
            Booking-->>API: Return conflict
            API-->>Customer: 409 Conflict
        else Resources are available
            Booking->>DB: Save the appointment with the selected bay and technician
            alt Transaction commits
                DB-->>Booking: Return saved appointment
                Booking-->>API: Return booking result
                API-->>Customer: 201 Created
            else Database detects an overlap on write
                DB-->>Booking: Report conflict
                Booking-->>API: Return conflict
                API-->>Customer: 409 Conflict
            end
        end
    else Booking is rejected before acquiring the lock
        Booking-->>API: Return reason for rejection
        API-->>Customer: Return corresponding error status
    end
```

| Outcome | API response | Meaning for the customer |
| --- | --- | --- |
| Appointment booked | `201 Created` | Returns the appointment ID, scheduled start and end, and assigned bay and technician. |
| Vehicle already has an overlapping booking | `409 VEHICLE_ALREADY_BOOKED` | Choose another time for this vehicle. |
| No bay or qualified technician is available | `409 SLOT_UNAVAILABLE` | The dealership lacks the resources for the requested slot. |

*The API returns `201 Created` after the booking transaction commits.*

#### 3.1.2. Start service

**The assigned technician starts the job through `PATCH /api/appointments/:appointment_id/start`.**

1. The technician selects an assigned appointment and requests to start it.
2. The backend checks the assignment. The job can start **at or after the scheduled start and before the scheduled end**, provided the bay, technician, and vehicle are all free at that time.
3. The backend records the server time in `started_at` and returns it. If the technician repeats the request while the job is in progress, the API returns the original start time.

```mermaid
sequenceDiagram
    autonumber
    actor Tech as Technician
    participant API as REST API
    participant Booking as Appointment service
    participant DB as Database

    Tech->>API: Request to start the job
    API->>Booking: Forward request after validating token and role
    Booking->>DB: Acquire dealership lock and read assigned appointment
    DB-->>Booking: Return appointment state
    alt Job is in progress
        Booking-->>API: Return stored started_at
        API-->>Tech: 200 OK
    else Job is booked and has yet to start
        Booking->>DB: Acquire vehicle lock and check current resource usage
        alt Within the booked window and resources are free
            Booking->>DB: Save started_at
            DB-->>Booking: Return write result
            Booking-->>API: Return appointment ID and started_at
            API-->>Tech: 200 OK
        else Too early, too late, or resources are busy
            Booking-->>API: Return reason for rejection
            API-->>Tech: 409 Conflict
        end
    else Job is canceled or completed
        Booking-->>API: Reject start
        API-->>Tech: 409 Conflict
    end
```

| Outcome | API response | Meaning for the technician |
| --- | --- | --- |
| Job started | `200 OK` | Returns the appointment ID and `started_at`. |
| Assigned appointment could not be found | `404 APPOINTMENT_NOT_FOUND` | The ID is unknown or the appointment is assigned to another technician. |
| Outside the allowed window, canceled, or completed | `409 Conflict` | The API explains why the job cannot start. |
| Resources are still occupied by another job | `409 APPOINTMENT_RESOURCES_BUSY` | Wait for the active job to end and retry if the appointment window is still open. |

**Example.** For a 09:00–09:30 appointment, the technician can start at 09:15 if all resources are free. The backend estimates a 09:45 finish and logs a warning if a later appointment could be affected. If the job is still in progress at 09:45, the backend uses a buffer when evaluating new bookings for the same bay or technician. Before a later job can start, its bay, technician, and vehicle must all be free in practice.

#### 3.1.3. Complete service

**The assigned technician completes the job. An administrator can close it if the technician leaves it open.**

| Endpoint | Caller and permissions |
| --- | --- |
| `PATCH /api/appointments/:appointment_id/complete` | The assigned technician can close their own job. |
| `PATCH /api/admin/appointments/:appointment_id/complete` | An administrator can close an open job at any dealership. The backend logs the administrator's ID when it first records the completion time. |

1. The caller selects the job and requests completion. The backend checks permissions for the endpoint being called.
2. If the job is **in progress**, the backend records the server time in `completed_at` and releases the bay, technician, and vehicle.
3. The API returns the appointment ID and completion time. For an already completed job, it returns the stored completion time.

```mermaid
sequenceDiagram
    autonumber
    actor User as Technician or administrator
    participant API as REST API
    participant Booking as Appointment service
    participant DB as Database

    User->>API: Request to complete the job
    API->>Booking: Forward request after validating token and role
    Booking->>DB: Check access to the appointment and read its state in a transaction
    DB-->>Booking: Return appointment data
    alt Job is already completed
        Booking-->>API: Return stored completed_at
        API-->>User: 200 OK
    else Job is in progress
        Booking->>DB: Save completed_at
        DB-->>Booking: Return write result
        opt Caller is an administrator
            Booking->>Booking: Log administrator ID
        end
        Booking-->>API: Return appointment ID and completed_at
        API-->>User: 200 OK
    else Job has yet to start or is canceled
        Booking-->>API: Reject completion
        API-->>User: 409 Conflict
    end
```

| Outcome | API response | Meaning for the caller |
| --- | --- | --- |
| Job completed | `200 OK` | Returns the appointment ID and `completed_at`. |
| Appointment could not be found within the caller's access | `404 APPOINTMENT_NOT_FOUND` | Check the appointment ID or the technician assignment. |
| Job has yet to start or is canceled | `409 APPOINTMENT_NOT_COMPLETABLE` | The appointment is ineligible for completion. |

#### 3.1.4. Cancel an appointment

**A customer cancels their own appointment through `PATCH /api/appointments/:appointment_id/cancel`.**

1. The customer selects an appointment to cancel. The backend checks that the appointment belongs to the customer.
2. The customer can cancel **before the scheduled end, provided service has yet to start**. For example, a 09:00–09:30 appointment can still be canceled at 09:15 if the technician has yet to start.
3. The backend records the server time in `canceled_at`, keeps the appointment record, and releases the bay, technician, and vehicle. The API returns the same stored cancellation time on subsequent requests.

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as REST API
    participant Booking as Appointment service
    participant DB as Database

    Customer->>API: Request to cancel the appointment
    API->>Booking: Forward request after validating token and role
    Booking->>DB: Find customer's appointment, lock dealership, and read state
    DB-->>Booking: Return appointment data
    alt Appointment is already canceled
        Booking-->>API: Return stored canceled_at
        API-->>Customer: 200 OK
    else Service has yet to start and scheduled end is in the future
        Booking->>DB: Save canceled_at
        DB-->>Booking: Return write result
        Booking-->>API: Return appointment ID and canceled_at
        API-->>Customer: 200 OK
    else Job has started, has completed, or has reached its scheduled end
        Booking-->>API: Reject cancellation
        API-->>Customer: 409 Conflict
    end
```

| Outcome | API response | Meaning for the customer |
| --- | --- | --- |
| Appointment canceled | `200 OK` | Returns the appointment ID and `canceled_at`. |
| Customer's appointment could not be found | `404 APPOINTMENT_NOT_FOUND` | Check the submitted appointment ID. |
| Appointment is ineligible for cancellation | `409 APPOINTMENT_NOT_CANCELABLE` | The job has started, has completed, or has reached its scheduled end. |

An appointment that has yet to start holds its resources until the scheduled end unless the customer cancels it. Check-in, marking no-shows, and early release for no-shows are open decisions.

### 3.2. Catalog flows

**Customers browse dealerships and service types before booking.** Both catalog endpoints are public. The app submits the selected dealership and service type IDs with the booking request.

| Endpoint | Returned data |
| --- | --- |
| `GET /api/dealerships` | ID, name, address, and zone for each dealership. |
| `GET /api/service-types` | ID, name, and standard duration in minutes for each service type. |

1. **Open the catalog.** The customer opens the dealership or service type picker. The app calls the corresponding endpoint.
2. **Read the data.** The backend retrieves the requested list from the database in ascending ID order.
3. **Display the choices.** The API returns the list for the customer to choose from. An empty catalog returns an empty list.

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as REST API
    participant DB as Database

    Customer->>API: Open the dealership or service type catalog
    API->>DB: Read the requested list
    alt Read succeeds
        DB-->>API: Return list, which may be empty
        API-->>Customer: 200 OK with available choices
    else Database is temporarily unavailable
        DB-->>API: Report database access error
        API-->>Customer: 503 DATABASE_UNAVAILABLE
    end
```

| Outcome | API response | Meaning for the customer |
| --- | --- | --- |
| Catalog read succeeds | `200 OK` | The app displays the list or an empty catalog state. |
| Request limit exceeded | `429 TOO_MANY_REQUESTS` | Wait for the time given in the `Retry-After` header before retrying. |
| Database temporarily unavailable | `503 DATABASE_UNAVAILABLE` | The catalog is temporarily unavailable. |

### 3.3. Account and authentication flows

Customers can register an account directly. Customers, technicians, and administrators sign in through the same endpoint. After successful sign-in, the app receives a token and includes it in requests that require authentication.

#### 3.3.1. Register a customer account

**`POST /api/auth/register` creates an account and a customer profile.**

1. The customer enters their full name, phone number, password, and password confirmation.
2. The backend validates the input and checks whether the phone number is already in use. If the request can proceed, it hashes the password and creates the account and customer profile in one transaction.
3. The API returns the user ID, customer ID, full name, and phone number. The customer then signs in to obtain a token.

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as REST API
    participant DB as Database

    Customer->>API: Send registration details
    API->>API: Validate input
    API->>DB: Look up phone number
    DB-->>API: Return lookup result
    alt Phone number is available for registration
        API->>API: Hash password
        API->>DB: Create account and customer profile
        DB-->>API: Return newly created account details
        API-->>Customer: 201 Created
    else Phone number is already in use
        API-->>Customer: 409 ACCOUNT_CONFLICT
    end
```

| Outcome | API response | Meaning for the customer |
| --- | --- | --- |
| Account created | `201 Created` | The customer can sign in with the new account. |
| Invalid registration data | `400 VALIDATION_DTO_FAILED` | Check the fields identified in the response. |
| Phone number is already in use | `409 ACCOUNT_CONFLICT` | The request could not create an account with this number. |

#### 3.3.2. Sign in and retrieve the current identity

- **`POST /api/auth/login`.** The user enters their phone number and password. The backend checks the credentials, derives roles from the associated profiles, and returns an access token and user details on success.
- **`GET /api/auth/me`.** The app submits the access token to retrieve the current identity. After validating it, the API returns the user ID and roles carried in the token.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API as REST API
    participant DB as Database

    User->>API: Sign in with phone number and password
    API->>DB: Read account and associated profiles
    DB-->>API: Return lookup result
    API->>API: Check password
    alt Credentials are valid
        API-->>User: 200 OK with access token and user details
        opt App needs the current identity
            User->>API: Call GET /api/auth/me with the token
            API->>API: Validate token
            API-->>User: 200 OK with user ID and roles
        end
    else Phone number or password is incorrect
        API-->>User: 401 INVALID_CREDENTIALS
    end
```

| Outcome | API response | Meaning for the user |
| --- | --- | --- |
| Sign-in succeeds | `200 OK` | The app receives a Bearer token valid for one hour and the account details. |
| Incorrect phone number or password | `401 INVALID_CREDENTIALS` | Check the credentials. |
| Sign-in limit exceeded | `429 TOO_MANY_ATTEMPTS` | Wait for the time given in the `Retry-After` header before retrying. |
| Current identity requested with a valid token | `200 OK` | The app receives `user_id` and `roles`. |
| Current identity requested with a missing, invalid, or expired token | `401 UNAUTHORIZED` | The app must supply a valid token. |

<a id="data-model-and-prevention-of-overlapping-bookings"></a>

## 4. Data model and prevention of overlapping bookings

### 4.1. Data model and entity relationships

- **Accounts and roles.** `users` stores account information. `customers`, `technicians`, and `admins` store the profiles for the corresponding roles.
- **Vehicle repair shops and service bays.** `dealerships` stores the repair shop locations. `zones` groups those locations by area. `service_bays` lists the bays at each shop.
- **Services and qualifications.** `service_types` stores the types of service and their standard durations. `technician_service_types` records which technicians are qualified to perform each service.
- **Appointments.** `appointments` stores each booking with its customer, license plate, service type, dealership, scheduled window, and assigned resources. It also stores the start, completion, or cancellation time as those events occur.

![Vehicle service booking ERD showing the ten tables and their relationships](assets/erd.svg)

**Example.** A customer books an oil change for today and a brake inspection for next week. Both bookings share the same customer profile. Each stores its own service type, appointment window, and resource assignments.

#### Relationships between tables

| No. | Relationship | Cardinality and keys |
| ---: | --- | --- |
| 1 | Account and role profiles | An account can have at most one customer profile, one technician profile, and one administrator profile. Each profile belongs to exactly one account. Its `user_id` references `users.id` and is unique within that profile table. |
| 2 | Zone and dealership | A zone can contain many dealerships. Each dealership belongs to one zone through `dealerships.zone_id`. |
| 3 | Dealership and resources | A dealership can have many bays and technicians. Each bay or technician belongs to one dealership through `dealership_id`. |
| 4 | Technician and service type | `technician_service_types` represents a many-to-many relationship. The composite primary key `(technician_id, service_type_id)` keeps each qualification pair unique. The backend checks these pairs during assignment. |
| 5 | Customer and appointment | A customer can book many appointments. Each appointment belongs to one customer through `appointments.customer_id`. |
| 6 | Service type and appointment | A service type can appear in many appointments. Each appointment is for one service type through `appointments.service_type_id`. |
| 7 | Dealership and appointment | A dealership can host many appointments. Each appointment takes place at one dealership through `appointments.dealership_id`. |
| 8 | Bay, technician, and appointment | A bay or technician can be assigned to many appointments over time. Each appointment has one bay and one technician. Two composite foreign keys combine `dealership_id` with `service_bay_id` or `technician_id` to ensure both resources belong to its dealership. |

**Vehicle identity.** `appointments.vehicle_license_plate` stores the normalized plate. The backend uses this value to identify the same vehicle when checking for overlap across dealerships.

[ERD source](drafts/erd.mmd) · [DBML model](drafts/schema.dbml)

### 4.2. Table structure

The [DBML model](drafts/schema.dbml) shows the table structures and relationships in DBML Diagram Preview. The layout is stored in [`schema.dbdiagram`](drafts/schema.dbdiagram).

![Table structures and relationships in DBML Diagram Preview](assets/table.svg)

#### Tables and key fields

Tables use an automatically generated `id` as their primary key. `technician_service_types` uses the technician and service type IDs together as its primary key.

| Table | Purpose | Key fields | Keys and relationships |
| --- | --- | --- | --- |
| `zones` | Groups repair shops by area. | `id`, `name` | Zone name is unique. |
| `dealerships` | Stores each shop's name and address. | `id`, `name`, `address`, `zone_id` | `zone_id` references `zones.id`. |
| `service_bays` | Lists the service bays at each shop. | `id`, `code`, `dealership_id` | `dealership_id` references `dealerships.id`. Bay codes are unique within each shop. |
| `service_types` | Stores the service catalog and standard durations in minutes. | `id`, `name`, `duration_minutes` | Appointments and technician qualifications reference `id`. |
| `users` | Stores account information for sign-in. | `id`, `full_name`, `phone_number`, `password_hash` | Phone number is unique. The backend stores a password hash. |
| `customers` | Identifies accounts that can book appointments. | `id`, `user_id` | `user_id` references `users.id` and is unique within the table. |
| `technicians` | Stores technician profiles and their place of work. | `id`, `user_id`, `dealership_id`, `level` | `user_id` references `users.id` and is unique within the table. `dealership_id` references `dealerships.id`. |
| `admins` | Identifies accounts with administrator permissions. | `id`, `user_id` | `user_id` references `users.id` and is unique within the table. |
| `technician_service_types` | Records the types of service each technician can perform. | `technician_id`, `service_type_id` | These columns are foreign keys to `technicians` and `service_types` and form the composite primary key. |
| `appointments` | Stores bookings, assigned resources, and lifecycle timestamps. | `id`, `customer_id`, `vehicle_license_plate`, and the assignment and time fields below | Links the customer, service type, dealership, bay, and technician. |

#### The `appointments` table

| Column | Data type | Required | Meaning |
| --- | --- | :---: | --- |
| `id` | `integer` | Yes | Appointment ID, generated on creation. |
| `customer_id` | `integer` | Yes | Customer who owns the booking, referencing `customers.id`. |
| `vehicle_license_plate` | `varchar(32)` | Yes | Normalized license plate of the vehicle being serviced. |
| `service_type_id` | `integer` | Yes | Selected service type, referencing `service_types.id`. |
| `dealership_id` | `integer` | Yes | Shop performing the service, referencing `dealerships.id`. |
| `service_bay_id` | `integer` | Yes | Assigned bay. With `dealership_id`, it references `service_bays(dealership_id, id)`. |
| `technician_id` | `integer` | Yes | Assigned technician. With `dealership_id`, it references `technicians(dealership_id, id)`. |
| `scheduled_start_at` | `timestamptz(6)` | Yes | Booked start time. |
| `scheduled_end_at` | `timestamptz(6)` | Yes | Booked end time, calculated from the start and the service duration at booking time. |
| `started_at` | `timestamptz(6)` | No | Actual time the technician started service. Defaults to `NULL`. |
| `completed_at` | `timestamptz(6)` | No | Time the technician or administrator recorded completion. Defaults to `NULL`. |
| `canceled_at` | `timestamptz(6)` | No | Time the customer canceled the appointment. Defaults to `NULL`. |
| `created_at` | `timestamptz(6)` | Yes | Time the database created the record. Defaults to `CURRENT_TIMESTAMP`. |

**Example.** An appointment booked for **09:00–09:30** may start at **09:05** and finish at **09:25**. The two `scheduled_*` columns preserve the booked window. `started_at` and `completed_at` store the actual times.

### 4.3. Data constraints

#### Data validity on write

| Rule | How the database enforces it |
| --- | --- |
| An appointment must reference existing records | Foreign keys require the customer, service type, and shop to exist. |
| The bay and technician must belong to the selected shop | Two composite foreign keys check `(dealership_id, service_bay_id)` and `(dealership_id, technician_id)`. An appointment at shop A referencing a bay at shop B is rejected even if that bay ID exists. |
| Duration and appointment window must be valid | `CHECK` constraints require `duration_minutes > 0` and `scheduled_end_at > scheduled_start_at`. |
| Identifying data must be unique | Phone numbers are unique in `users`. Each role profile table allows at most one record per `user_id`. Bay codes are unique within a shop. Service names are unique after trimming surrounding whitespace and comparing without regard to case. The technician and service type pair is the qualification table's composite primary key. |

The Prisma schema defines keys, relationships, and required fields. SQL migrations add the `CHECK` constraints, the unique index on normalized service names, and the overlap constraints.

#### When do appointments overlap?

PostgreSQL applies three `EXCLUDE USING gist` constraints to appointments that have not been canceled. The database prevents two appointments from sharing overlapping reservation windows if they use the same **bay**, **technician**, or **normalized license plate**. The plate rule applies across shops.

| Appointment status | Reservation window |
| --- | --- |
| Incomplete, completed on time, or completed late | From `scheduled_start_at` to `scheduled_end_at`. |
| Completed early | From `scheduled_start_at` to `completed_at`. If completion is recorded at or before the scheduled start, the window is empty. |
| Canceled | The record is retained. Overlap constraints consider only records where `canceled_at IS NULL`. |

The intervals are **`[start, end)`**. A bay reserved for **09:00–09:30** can take another appointment from **09:30**. If the job finishes at **09:25**, the remaining reservation is released from **09:25**.

#### Business checks in the backend

During booking, the backend normalizes the plate, checks opening hours, and uses `technician_service_types` to verify that the technician is qualified for the requested service. When a job runs long, it estimates how much longer the bay and technician will be occupied when evaluating new bookings, as explained in Section 3.1.2. Availability indexes support queries for scheduled appointments and jobs still in progress.

### 4.4. Concurrent bookings

**Example.** Two customers request **09:00–09:30** for different vehicles at the same shop. There is one suitable bay left and enough technicians. Request A acquires the lock first.

```mermaid
sequenceDiagram
    autonumber
    participant A as Transaction A
    participant DB as Database
    participant B as Transaction B

    A->>DB: Acquire dealership lock
    DB-->>A: Grant lock to A
    B->>DB: Request lock for the same dealership
    Note over DB,B: B waits for the lock before checking availability
    A->>DB: Read schedules for bays and technicians
    DB-->>A: One bay and a qualified technician are available
    A->>DB: Save the appointment and commit
    DB-->>A: Transaction commits and releases the lock
    DB-->>B: Grant lock to B
    B->>DB: Read schedules after acquiring the lock
    DB-->>B: The bay is now booked for this window
    B->>DB: End transaction because no bay is available
    Note over A,B: API returns 201 to A and 409 SLOT_UNAVAILABLE to B
```

1. **Acquire the lock before reading schedules.** The backend calls `pg_advisory_xact_lock` with the dealership ID. At that dealership, requests enter the availability check and write one at a time. The transaction releases the lock when it ends.
2. **Check and write in the same transaction.** Once it holds the lock, the backend checks vehicle conflicts, finds an available bay and technician, and saves the appointment if conditions are met. B reads the schedule after A has saved its booking. If another eligible bay and technician are free, B can still book.
3. **Prevent conflicts across dealerships.** Requests at different dealerships take different locks. If both request an overlapping window for the same vehicle, the plate constraint allows at most one booking to be stored. The backend returns `409 VEHICLE_ALREADY_BOOKED` to the request that encounters the conflict.

Integration tests cover concurrent requests competing for a bay or technician, repeated requests for one vehicle, and simultaneous bookings for the same vehicle at two dealerships.

<a id="technology-choices"></a>

## 5. Technology choices

### 5.1. Backend and database

| Technology | Role and rationale |
| --- | --- |
| **TypeScript and Node.js** | TypeScript checks the types of data passed between controllers, services, and models at compile time. Node.js runs all three functional areas in one application serving an API that primarily reads and writes database records. |
| **Express** | Provides the REST API. Routers group appointment, catalog, and account endpoints. Middleware applies authentication, authorization, and input validation per route, leaving business rules in services. |
| **Zod** | Validates HTTP input at runtime, including the license plate and requested start time. The service receives validated input and applies rules such as opening hours and resource availability. |
| **PostgreSQL** | Stores appointments and their links to customers, shops, bays, and technicians. Transactions and dealership locks protect availability checks and writes. Range types and exclusion constraints prevent overlapping bookings for the same resource, including the same vehicle at different dealerships. |
| **Prisma** | Generates a typed client for relational queries and lets related booking operations share a transaction. SQL migrations define the exclusion constraints and partial indexes that the system uses in PostgreSQL. |
| **`jose`** | Signs and verifies JWT access tokens. Middleware uses the token's identity and roles on protected routes. Services check permissions on specific appointment records. |

### 5.2. Exercising and testing the API

| Technology | Role and rationale |
| --- | --- |
| **OpenAPI, Swagger UI, and cURL** | OpenAPI describes inputs, responses, and token requirements. Swagger UI and cURL let reviewers exercise the booking flow directly through the REST API. |
| **Docker Compose** | Runs local PostgreSQL with separate development and test configurations. Tests use a separate database and volume so they can create and clean up their own records independently of development data. |
| **Vitest and `node:test`** | Vitest runs unit tests for business rules and integration tests through the API with PostgreSQL. The integration suite covers requests competing for resources, where correctness depends on transactions and database constraints. `node:test` covers environment configuration and the shared response contract. |

<a id="observability-performance-and-reliability"></a>

## 6. Observability, performance, and reliability

### 6.1. Observability

**HTTP logs.** After a response for a request under `/api` completes, the backend writes one JSON line to stdout. The log includes the request ID, method, normalized path, HTTP status, error code when applicable, and processing time.

**Finding a request.** The backend generates a `request_id` and returns it in the `X-Request-Id` header. When a customer reports an error, an operator can use that ID to find the corresponding log entry. Input logging is enabled for selected appointment routes and runs only after validation. License plates, phone numbers, and passwords are masked in logged input.

**Business event logs.** The backend writes a plain-text warning if a late start may affect later appointments. When an administrator records completion for the first time, the backend also logs the appointment ID and administrator ID.

### 6.2. Performance and scalability

**Narrowing availability queries.** The backend retrieves appointments that may affect the requested window, including scheduled overlaps and jobs that are still in progress and may run long. Partial indexes support both groups of records for bays and technicians. They exclude canceled appointments.

**Bay availability measurement.** The following exploratory results come from `EXPLAIN ANALYZE` on local PostgreSQL with **50,000 synthetic appointments**, 10 dealerships, and 5 bays per dealership. The data was cached and included no jobs in progress. The measurement used hand-written SQL equivalent to the query being examined.

| Index configuration | Rows removed by the filter | Observed execution time |
| --- | ---: | ---: |
| Index created by the overlap constraint | 4,995 | 0.37–0.60 ms |
| Added index on bay and scheduled end | 4,995 | 0.67 ms |
| Also added the index for jobs in progress | 385 | 0.06 ms |

With both added indexes, the number of rows removed by the filter fell from **4,995 to 385** in this query measurement.

**Lock scope and rate limiting.** Dealership-level locking allows requests at different dealerships to proceed in parallel. Requests at the same dealership wait for the transaction holding its lock to finish. Rate-limit counters live in the memory of each process and reset when that process restarts.

### 6.3. Reliability

| Situation | Current behavior |
| --- | --- |
| Two requests compete for resources | The backend checks and writes inside a transaction with a dealership lock. Database constraints protect the write. The API returns `409` if resources are unavailable or the vehicle already has an overlapping appointment. |
| Database is temporarily unavailable or the booking transaction times out | The API returns `503 DATABASE_UNAVAILABLE`. A failed transaction rolls back. The API returns a new appointment only after the write succeeds. |
| A user repeats a start, completion, or cancellation request | If the action was already recorded and the appointment is still eligible to return that result, the API returns the original timestamp. For a repeat start request, the job must still be in progress. |
| A customer repeats a create request | The overlap constraints prevent an additional booking for the same vehicle and time. If the original response was lost, the repeated request may return `409 VEHICLE_ALREADY_BOOKED`. |

`GET /health` reports that the API process is responding. Integration tests cover competition for bays and technicians, bookings for the same vehicle at two dealerships, and transaction timeouts while waiting for a lock.

<a id="genai-in-the-design-process"></a>

## 7. GenAI in the design process

### 7.1. How I worked with AI

I used AI to clarify questions the brief left open, compare design options, and identify cases to test. I gave it the context for Scenario A and asked how each option would affect the booking flow. I reviewed the proposals, chose the rules for this assessment, and recorded the reasoning. For example, the requirement to check the bay and technician for the full service duration came from the brief. Shared workshop hours and standard durations by service type were project decisions.

### 7.2. Design decisions AI helped explore

| Design question | How AI helped | My decision and rationale |
| --- | --- | --- |
| **Who can book an appointment?** | AI identified two interpretations of “user” in the brief: customers booking directly or staff booking on their behalf. It proposed customer self-booking and raised questions about permissions and customer profile selection for staff-assisted booking. | I chose **customer self-booking**. This meets all three core requirements and keeps testing focused on allocating bays and technicians. |
| **What happens when two requests compete for the same resource?** | The initial design was to try selecting resources again once if a write conflicted. AI helped compare that approach with acquiring a lock before reading availability. | I chose **a lock per dealership**, followed by the availability check and write in one transaction. The next request sees the stored appointment and can choose another eligible resource if one is available. I kept the database constraint on vehicle plates to prevent overlapping bookings across dealerships. |
| **What should the architecture diagram show?** | The first AI-drafted diagram emphasized code layers and technology names. On review, it did a poor job of showing the system boundary and functional areas. | I asked for **a system overview** and **a separate view of the backend's internal layers**. The overview shows components and their roles. The detailed view numbers the request and response paths so readers can follow them alongside the component descriptions. |

### 7.3. How I verified the design

I checked the diagrams and rules against the data model, migrations, and API behavior. The concurrency tests isolate **bay capacity** and **technician capacity**. With two bays and enough technicians, five concurrent requests can create only two appointments. With one qualified technician, five concurrent requests can create only one. Another case sends concurrent requests for the same vehicle at two dealerships and checks that only one appointment is stored.

These checks make the design verifiable through observable outcomes: the number of bookings created under contention and the error returned to the remaining requests.
