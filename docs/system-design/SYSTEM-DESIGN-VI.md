<h1 align="center">Thiết kế hệ thống đặt lịch dịch vụ ô tô</h1>

<p align="center">
  <strong>Keyloop Technical Assessment</strong><br>
  Scenario A · The Unified Service Scheduler
</p>

<p align="center">
  <strong>Thịnh Phát Mai</strong><br>
  <em>Tháng 12 năm 2026</em>
</p>

![Minh họa 3D quá trình tiếp nhận yêu cầu, kiểm tra khoang và kỹ thuật viên, rồi xác nhận lịch hẹn](assets/smart-garage_car.gif)
<!-- (assets/booking-flow-3d.gif) -->

**Mục lục**

1. [Bài toán, phạm vi và giả định](#bai-toan-pham-vi-va-gia-dinh)
2. [Kiến trúc và vai trò các thành phần](#kien-truc-va-vai-tro-cac-thanh-phan)
3. [Mô tả luồng dữ liệu](#mo-ta-luong-du-lieu)
4. [Mô hình dữ liệu và chống trùng lịch](#mo-hinh-du-lieu-va-chong-trung-lich)
5. [Lựa chọn công nghệ](#lua-chon-cong-nghe)
6. [Observability, hiệu năng và độ tin cậy](#observability-hieu-nang-va-do-tin-cay)
7. [GenAI trong giai đoạn thiết kế](#genai-trong-giai-doan-thiet-ke)

<a id="bai-toan-pham-vi-va-gia-dinh"></a>

## 1. Bài toán, phạm vi và giả định

### 1.1. Bài toán

Scenario A (*The Unified Service Scheduler*) yêu cầu xây dựng hệ thống thay thế quy trình đặt lịch dịch vụ ô tô thủ công tại đại lý. Một lịch hẹn chỉ có thể được xác nhận khi đại lý có đủ cả khoang dịch vụ và kỹ thuật viên phù hợp cho toàn bộ thời lượng thực hiện. [Đề bài Keyloop, trang 1–2](../../Keyloop%20Coding%20Challange.pdf)

1. **Tiếp nhận yêu cầu đặt lịch.** Người dùng chọn xe, loại dịch vụ, đại lý và giờ bắt đầu mong muốn.
2. **Kiểm tra khả dụng trước khi xác nhận.** Hệ thống kiểm tra tại đại lý đã chọn xem một khoang dịch vụ và một kỹ thuật viên đủ chuyên môn có cùng rảnh trong toàn bộ khung giờ hay không.
3. **Lưu lịch hẹn đã xác nhận.** Khi đặt thành công, hệ thống lưu lịch hẹn cùng khách hàng, xe, khoang và kỹ thuật viên được phân công.

### 1.2. Phạm vi hiện thực

- **Luồng chính:** Hệ thống hiện thực REST API cho phép khách hàng tự đặt lịch. Backend kiểm tra yêu cầu, phân công tài nguyên và lưu lịch đã xác nhận trong cơ sở dữ liệu. Nếu giờ đã chọn hết chỗ, API trả phản hồi để khách hàng biết.
- **Luồng hỗ trợ:** Đăng ký, đăng nhập và tra cứu danh mục đại lý, loại dịch vụ. Khách hàng có thể hủy lịch của mình theo quy tắc nghiệp vụ. Kỹ thuật viên được phân công có thể ghi nhận lúc bắt đầu và hoàn thành dịch vụ.
- **Quản trị viên:** Có thể ghi nhận hoàn thành tại bất kỳ đại lý nào cho một ca đã bắt đầu mà kỹ thuật viên chưa đóng. Thao tác này giải phóng khoang, kỹ thuật viên và xe. Backend ghi ID của quản trị viên thực hiện vào log.
- **Client giả lập:** Ví dụ cURL và Swagger UI/OpenAPI giúp chạy thử luồng đặt lịch qua API.
- **Hướng mở rộng trong tương lai:** Cho phép nhân viên đặt lịch thay khách hàng, gợi ý giờ trống tiếp theo và hỗ trợ lịch làm việc riêng của từng kỹ thuật viên.

### 1.3. Giả định và quyết định nghiệp vụ

| STT | Điểm đề bài để ngỏ | Quy tắc áp dụng trong bài nộp |
| ---: | --- | --- |
| 1 | Ai đặt lịch và xe được nhận diện thế nào? | Khách đã đăng nhập đặt lịch bằng tài khoản của mình. Hệ thống dùng biển số Việt Nam đã chuẩn hóa để nhận diện xe và kiểm tra trùng giờ giữa các đại lý. Việc xác minh chủ xe nằm ngoài phạm vi hiện tại. Một khách có thể đặt nhiều xe khác nhau cùng giờ nếu còn đủ tài nguyên. |
| 2 | Thời lượng được tính thế nào? | Mỗi loại dịch vụ có một thời lượng chuẩn tính bằng phút, áp dụng cho mọi mẫu xe trong phạm vi bài nộp. Backend tính giờ kết thúc từ giờ bắt đầu và lưu cả hai mốc khi xác nhận. Lịch đã xác nhận giữ nguyên khung giờ nếu thời lượng trong danh mục thay đổi về sau. |
| 3 | Tài nguyên nào đủ điều kiện? | Mỗi khoang tại đại lý được chọn có thể phục vụ mọi loại dịch vụ trong danh mục mẫu. Kỹ thuật viên phải thuộc đại lý đó và có chuyên môn cho loại dịch vụ yêu cầu. Chuyên môn theo loại dịch vụ áp dụng cho mọi mẫu xe trong phạm vi bài nộp. |
| 4 | Phân công thế nào khi có nhiều lựa chọn? | Backend chọn ngẫu nhiên một khoang còn trống và một kỹ thuật viên đủ chuyên môn còn rảnh trong toàn bộ khung giờ. Cấp bậc kỹ thuật viên chỉ dùng để mô tả. |
| 5 | Khi nào có thể đặt lịch? | Tất cả đại lý dùng giờ xưởng 07:30–17:00 từ thứ Hai đến thứ Bảy theo múi giờ `Asia/Ho_Chi_Minh`. Toàn bộ lịch hẹn phải nằm trong giờ mở cửa. Giờ bắt đầu có thể là bất kỳ mốc hợp lệ nào sau thời điểm gửi yêu cầu và cách thời điểm đó tối đa 90 ngày. |
| 6 | Khi nào hai lịch xung đột? | Hai lịch có thể nối tiếp tại cùng một mốc. Các lịch còn giữ tài nguyên không được chồng giờ trên cùng khoang, kỹ thuật viên hoặc xe. Hoàn thành sớm giải phóng thời gian còn lại cho cả ba. |
| 7 | Khách có thể hủy lịch khi nào? | Khách có thể hủy lịch của mình khi dịch vụ chưa bắt đầu và vẫn còn trước giờ kết thúc dự kiến, kể cả khi đã qua giờ bắt đầu theo lịch. Backend giữ bản ghi đã hủy và giải phóng ngay khoang, kỹ thuật viên và xe. |

<a id="kien-truc-va-vai-tro-cac-thanh-phan"></a>

## 2. Kiến trúc và vai trò các thành phần

### 2.1. Kiến trúc tổng thể

Khách hàng, kỹ thuật viên và quản trị viên thao tác qua cùng một REST API. Backend tập trung ba nhóm chức năng trong một ứng dụng: tài khoản và xác thực, danh mục, lịch hẹn. Cả ba dùng chung một cơ sở dữ liệu để các yêu cầu đặt lịch ở mọi đại lý đều được đối chiếu với các lịch đã xác nhận.

```mermaid
flowchart LR
    client["Client"]
    db[("Cơ sở dữ liệu")]

    subgraph backend["Backend đặt lịch · một ứng dụng"]
        api["REST API"]
        auth["Tài khoản và xác thực"]
        catalog["Danh mục"]
        booking["Lịch hẹn"]

        api --> auth
        api --> catalog
        api --> booking
    end

    client -->|"HTTP · JSON"| api
    auth --> db
    catalog --> db
    booking --> db
```

Backend quyết định khoang và kỹ thuật viên nào đủ điều kiện cho lịch khách yêu cầu. Cơ sở dữ liệu bảo vệ kết quả phân công bằng ràng buộc chống trùng lịch trên cùng khoang, kỹ thuật viên hoặc xe. API trả xác nhận cho khách sau khi giao dịch lưu lịch thành công.

### 2.2. Vai trò của từng thành phần

| STT | Thành phần | Trách nhiệm |
| ---: | --- | --- |
| 1 | Client | Gửi yêu cầu qua API và hiển thị kết quả. Khi đặt lịch, client cung cấp xe, loại dịch vụ, đại lý và giờ bắt đầu mong muốn. |
| 2 | REST API | Tiếp nhận yêu cầu HTTP, chuyển đến nhóm chức năng tương ứng và trả kết quả cho client. |
| 3 | Tài khoản và xác thực | Đăng ký khách hàng, xác thực người đăng nhập và cấp token mang thông tin định danh, vai trò để API kiểm tra quyền truy cập. |
| 4 | Danh mục | Cung cấp danh sách đại lý và loại dịch vụ, kèm thời lượng chuẩn của từng dịch vụ để khách chọn khi đặt lịch. |
| 5 | Lịch hẹn | Kiểm tra khả dụng, phân công khoang và kỹ thuật viên, tạo lịch hẹn và xử lý các thao tác hủy, bắt đầu, hoàn thành theo quyền của người dùng. |
| 6 | Cơ sở dữ liệu | Lưu tài khoản, danh mục, tài nguyên xưởng và lịch hẹn. Thực thi giao dịch và các ràng buộc chống chồng lấn khi nhiều yêu cầu cùng ghi lịch. |

### 2.3. Kiến trúc bên trong backend

Ba nhóm chức năng ở mục 2.1 cùng được tổ chức theo các lớp tiếp nhận HTTP, xử lý nghiệp vụ và truy cập dữ liệu. Sơ đồ minh họa một yêu cầu hợp lệ cần truy cập cơ sở dữ liệu. Các bước 1–7 theo chiều yêu cầu, các bước 8–14 theo chiều trả kết quả.

```mermaid
flowchart LR
    client(["Client"]):::external

    subgraph backend["Backend đặt lịch"]
        direction LR
        subgraph http["Tiếp nhận HTTP"]
            direction TB
            route["Route"]:::layer
            middleware["Middleware"]:::layer
            controller["Controller"]:::layer
            route -->|"2"| middleware
            middleware -->|"3"| controller
            controller -->|"12"| middleware
            middleware -->|"13"| route
        end

        service["Service<br/>Quy tắc nghiệp vụ<br/>Mở giao dịch khi cần"]:::core

        subgraph data["Truy cập dữ liệu"]
            direction TB
            model["Model"]:::layer
            connection["Kết nối cơ sở dữ liệu"]:::layer
            model -->|"6"| connection
            connection -->|"9"| model
        end

        http -->|"4"| service
        service -->|"5"| data
        data -->|"10"| service
        service -->|"11"| http
    end

    db[("Cơ sở dữ liệu")]:::external
    client -->|"1 · Yêu cầu HTTP"| http
    data -->|"7 · Lệnh dữ liệu"| db
    db -->|"8 · Kết quả"| data
    http -->|"14 · Phản hồi HTTP"| client

    classDef external fill:#f8fafc,color:#1e293b,stroke:#64748b
    classDef layer fill:#fff,color:#1e293b,stroke:#94a3b8
    classDef core fill:#dff3ee,color:#114a3c,stroke:#408775
    style backend fill:#edf3f8,color:#1e293b,stroke:#94a3b8
    style http fill:#f8fafc,color:#1e293b,stroke:#cbd5e1
    style data fill:#f8fafc,color:#1e293b,stroke:#cbd5e1
```

| STT | Thành phần | Bước trên sơ đồ | Trách nhiệm và dữ liệu xử lý |
| ---: | --- | --- | --- |
| 1 | Client | 1, 14 | **Bước 1:** Gửi yêu cầu HTTP với phương thức, đường dẫn, dữ liệu đầu vào và token nếu thao tác yêu cầu đăng nhập.<br/>**Bước 14:** Đọc mã trạng thái và nội dung JSON để hiển thị lịch đã xác nhận hoặc thông báo lỗi. |
| 2 | Route | 1–2, 13–14 | **Bước 1–2:** Đối chiếu phương thức và đường dẫn để chuyển yêu cầu vào chuỗi xử lý tương ứng. Ví dụ, yêu cầu tạo lịch đi qua bước kiểm tra quyền khách hàng.<br/>**Bước 13–14:** Phản hồi đã được controller gửi đi quay về Client qua kết nối HTTP. |
| 3 | Middleware | 2–3, 12–13 | **Bước 2:** Với route được bảo vệ, xác thực token và kiểm tra vai trò. Kiểm tra và chuẩn hóa dữ liệu theo quy tắc của route, ví dụ chuẩn hóa biển số khi đặt lịch.<br/>**Bước 3:** Chuyển yêu cầu hợp lệ và thông tin định danh đã xác thực sang controller.<br/>**Bước 12–13:** Thể hiện chiều phản hồi trên sơ đồ. Middleware ghi log có thể đọc trạng thái phản hồi khi yêu cầu kết thúc. |
| 4 | Controller | 3–4, 11–12 | **Bước 3–4:** Đọc dữ liệu đã kiểm tra và định danh người dùng từ ngữ cảnh yêu cầu, rồi gọi thao tác nghiệp vụ tương ứng.<br/>**Bước 11–12:** Nhận kết quả từ service và tạo phản hồi HTTP. Ví dụ, đặt lịch thành công trả `201` cùng lịch đã lưu và tài nguyên được phân công. |
| 5 | Service | 4–5, 10–11 | **Bước 4–5:** Áp dụng quy tắc nghiệp vụ và yêu cầu model đọc hoặc ghi dữ liệu. Khi đặt lịch, service tính giờ kết thúc từ thời lượng dịch vụ, kiểm tra giờ xưởng và mở giao dịch để khóa theo đại lý.<br/>**Bước 10:** Dùng dữ liệu model trả về để kiểm tra xung đột, chọn khoang và kỹ thuật viên, rồi yêu cầu lưu lịch.<br/>**Bước 11:** Sau khi giao dịch lưu lịch thành công, trả kết quả nghiệp vụ cho controller. |
| 6 | Model | 5–6, 9–10 | **Bước 5–6:** Chuyển thao tác service yêu cầu thành truy vấn hoặc lệnh ghi, dùng giao dịch được truyền vào nếu có. Ví dụ, lọc kỹ thuật viên theo đại lý và chuyên môn, rồi đọc các lịch có thể chồng giờ.<br/>**Bước 9–10:** Chuyển dữ liệu đã đọc hoặc kết quả ghi về service. |
| 7 | Kết nối cơ sở dữ liệu | 6–9 | **Bước 6–7:** Gửi truy vấn hoặc lệnh ghi qua kết nối do ứng dụng quản lý.<br/>**Bước 8–9:** Nhận dữ liệu, kết quả ghi hoặc lỗi từ cơ sở dữ liệu và chuyển về model. |
| 8 | Cơ sở dữ liệu | 7–8 | **Bước 7:** Thực thi truy vấn hoặc lệnh ghi. Khi ghi lịch, cơ sở dữ liệu kiểm tra ràng buộc chống chồng giờ cho khoang, kỹ thuật viên và xe.<br/>**Bước 8:** Trả dữ liệu truy vấn, kết quả ghi hoặc lỗi vi phạm ràng buộc. |

Các bước 12–14 biểu diễn đường phản hồi HTTP sau khi controller gửi kết quả. Middleware xác thực và kiểm tra đầu vào chỉ chạy ở chiều yêu cầu. Nếu yêu cầu bị từ chối, backend trả mã lỗi phù hợp tại bước phát hiện lỗi.

<a id="mo-ta-luong-du-lieu"></a>

## 3. Mô tả luồng dữ liệu

### 3.1. Luồng lịch hẹn

Khách hàng **đặt hoặc hủy lịch**. Kỹ thuật viên được phân công **bắt đầu hoặc hoàn thành ca**. Quản trị viên có thể **đóng ca đã bắt đầu** nếu kỹ thuật viên chưa đóng.

```mermaid
stateDiagram-v2
    direction LR
    state "Đã đặt" as booked
    state "Đang thực hiện" as started
    state "Hoàn thành" as completed
    state "Đã hủy" as canceled

    [*] --> booked: Khách đặt lịch thành công
    booked --> started: Kỹ thuật viên bắt đầu
    started --> completed: Kỹ thuật viên hoặc quản trị viên hoàn thành
    booked --> canceled: Khách hủy trước khi ca bắt đầu
```

#### 3.1.1. Đặt lịch

**Khách hàng đặt lịch dịch vụ cho xe qua `POST /api/appointments`.**

1. **Chọn lịch.** Khách hàng cung cấp biển số xe, chọn dịch vụ, đại lý và giờ bắt đầu mong muốn. Yêu cầu HTTP mang token để backend biết ai đang đặt lịch.
2. **Xác định khung giờ.** Backend lấy thời lượng chuẩn từ danh mục dịch vụ, tính giờ kết thúc và kiểm tra toàn bộ khung giờ có nằm trong giờ mở cửa hay không.
3. **Kiểm tra điều kiện đặt lịch.** Xe phải **không có lịch chồng giờ tại bất kỳ đại lý nào**. Tại đại lý đã chọn, **một khoang và một kỹ thuật viên đủ chuyên môn phải cùng rảnh trong toàn bộ khung giờ**.
4. **Phân công và lưu lịch.** Backend chọn một khoang và một kỹ thuật viên từ các tài nguyên đủ điều kiện, rồi lưu lịch cùng thông tin phân công trong một giao dịch.

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Khách hàng
    participant API as REST API
    participant Booking as Nghiệp vụ lịch hẹn
    participant DB as Cơ sở dữ liệu

    Customer->>API: Gửi yêu cầu đặt lịch và token
    API->>API: Xác thực, kiểm tra vai trò và dữ liệu
    API->>Booking: Chuyển yêu cầu và danh tính khách hàng
    Booking->>DB: Tra hồ sơ khách, đại lý và dịch vụ
    DB-->>Booking: Trả dữ liệu cần kiểm tra
    Booking->>Booking: Tính giờ kết thúc và kiểm tra giờ xưởng

    alt Yêu cầu hợp lệ và đại lý có thể cung cấp dịch vụ
        Booking->>DB: Mở giao dịch, lấy khóa theo đại lý
        Booking->>DB: Kiểm tra trùng lịch xe, đọc lịch của khoang và kỹ thuật viên phù hợp
        DB-->>Booking: Trả kết quả kiểm tra và dữ liệu lịch
        alt Xe đã có lịch trùng hoặc thiếu tài nguyên
            Booking->>DB: Hủy giao dịch
            Booking-->>API: Trả lỗi xung đột
            API-->>Customer: 409
        else Có đủ tài nguyên
            Booking->>DB: Ghi lịch với khoang và kỹ thuật viên đã chọn
            alt Giao dịch ghi lịch thành công
                DB-->>Booking: Trả kết quả lưu lịch
                Booking-->>API: Trả lịch vừa đặt
                API-->>Customer: 201 Created
            else Cơ sở dữ liệu phát hiện trùng lịch khi ghi
                DB-->>Booking: Báo xung đột
                Booking-->>API: Trả lỗi xung đột
                API-->>Customer: 409
            end
        end
    else Yêu cầu bị từ chối trước khi giữ tài nguyên
        Booking-->>API: Trả lý do từ chối
        API-->>Customer: Mã lỗi tương ứng
    end
```

| Kết quả | Phản hồi API | Ý nghĩa với khách hàng |
| --- | --- | --- |
| Đặt lịch thành công | `201 Created` | Nhận mã lịch hẹn, giờ bắt đầu, giờ kết thúc, khoang và kỹ thuật viên được phân công. |
| Xe đã có lịch chồng giờ | `409 VEHICLE_ALREADY_BOOKED` | Chọn giờ khác cho xe này. |
| Thiếu khoang hoặc kỹ thuật viên rảnh | `409 SLOT_UNAVAILABLE` | Giờ khách chọn tại đại lý đó không còn đủ tài nguyên. |

*API chỉ trả `201 Created` sau khi giao dịch lưu lịch hoàn tất.*

#### 3.1.2. Bắt đầu dịch vụ

**Kỹ thuật viên được phân công bắt đầu ca.** API: `PATCH /api/appointments/:appointment_id/start`.

1. Kỹ thuật viên chọn lịch được giao và gửi yêu cầu bắt đầu.
2. Backend kiểm tra kỹ thuật viên có được giao lịch này hay không. Ca chỉ được bắt đầu **từ giờ hẹn đến trước giờ kết thúc dự kiến**, khi khoang, kỹ thuật viên và xe đều rảnh.
3. Backend lưu giờ máy chủ vào `started_at` và trả giờ bắt đầu. Nếu kỹ thuật viên gửi lại yêu cầu khi ca đang diễn ra, API trả giờ đã lưu.

```mermaid
sequenceDiagram
    autonumber
    actor Tech as Kỹ thuật viên
    participant API as REST API
    participant Booking as Nghiệp vụ lịch hẹn
    participant DB as Cơ sở dữ liệu

    Tech->>API: Yêu cầu bắt đầu ca
    API->>Booking: Chuyển yêu cầu sau khi kiểm tra token và vai trò
    Booking->>DB: Lấy khóa theo đại lý và đọc lịch được phân công
    DB-->>Booking: Trả trạng thái lịch
    alt Ca đang thực hiện
        Booking-->>API: Trả started_at đã ghi
        API-->>Tech: 200 OK
    else Ca chưa bắt đầu và chưa hủy
        Booking->>DB: Lấy khóa theo xe và kiểm tra tài nguyên thực tế
        alt Đúng khung giờ và tài nguyên rảnh
            Booking->>DB: Ghi started_at
            DB-->>Booking: Trả kết quả lưu
            Booking-->>API: Trả mã lịch và started_at
            API-->>Tech: 200 OK
        else Chưa tới giờ, đã hết giờ hoặc tài nguyên còn bận
            Booking-->>API: Trả lý do từ chối
            API-->>Tech: 409 Conflict
        end
    else Ca đã hủy hoặc đã hoàn thành
        Booking-->>API: Từ chối bắt đầu
        API-->>Tech: 409 Conflict
    end
```

| Kết quả | Phản hồi API | Ý nghĩa với kỹ thuật viên |
| --- | --- | --- |
| Ca đã bắt đầu | `200 OK` | Nhận mã lịch và `started_at`. |
| Không tìm thấy lịch được phân công | `404 APPOINTMENT_NOT_FOUND` | Mã lịch không tồn tại hoặc lịch thuộc kỹ thuật viên khác. |
| Ngoài giờ được phép hoặc lịch đã hủy, đã hoàn thành | `409 Conflict` | API trả lý do ca không thể bắt đầu. |
| Tài nguyên vẫn đang phục vụ ca khác | `409 APPOINTMENT_RESOURCES_BUSY` | Chờ ca đang thực hiện kết thúc rồi thử lại nếu vẫn còn trong giờ hẹn. |

**Ví dụ:** Với lịch 09:00–09:30, kỹ thuật viên có thể bắt đầu lúc 09:15 nếu tài nguyên đều rảnh. Backend dự kiến ca kết thúc lúc 09:45 và ghi cảnh báo nếu có lịch sau bị ảnh hưởng. Nếu đến 09:45 mà ca vẫn chưa xong, backend tính thêm thời gian dự phòng khi xét các yêu cầu đặt lịch mới cho cùng khoang hoặc kỹ thuật viên. Để bắt đầu ca kế tiếp, khoang, kỹ thuật viên và xe phải thực sự rảnh.

#### 3.1.3. Hoàn thành dịch vụ

**Kỹ thuật viên hoàn thành ca được giao. Nếu kỹ thuật viên chưa đóng ca, quản trị viên có thể đóng ca đó.**

| Endpoint | Người gọi và phạm vi quyền |
| --- | --- |
| `PATCH /api/appointments/:appointment_id/complete` | Kỹ thuật viên được phân công đóng ca của mình. |
| `PATCH /api/admin/appointments/:appointment_id/complete` | Quản trị viên có thể đóng ca còn mở tại bất kỳ đại lý nào. Backend ghi ID quản trị viên vào log khi lưu thời điểm hoàn thành lần đầu. |

1. Người thao tác chọn ca và gửi yêu cầu hoàn thành. Backend kiểm tra quyền theo endpoint đã gọi.
2. Nếu **ca đang thực hiện**, backend lưu giờ máy chủ vào `completed_at` và giải phóng khoang, kỹ thuật viên và xe.
3. API trả mã lịch và giờ hoàn thành. Nếu ca đã hoàn thành, API trả giờ đã lưu.

```mermaid
sequenceDiagram
    autonumber
    actor User as Kỹ thuật viên hoặc quản trị viên
    participant API as REST API
    participant Booking as Nghiệp vụ lịch hẹn
    participant DB as Cơ sở dữ liệu

    User->>API: Yêu cầu hoàn thành ca
    API->>Booking: Chuyển yêu cầu sau khi kiểm tra token và vai trò
    Booking->>DB: Kiểm tra quyền trên lịch và đọc trạng thái trong giao dịch
    DB-->>Booking: Trả dữ liệu lịch
    alt Ca đã hoàn thành
        Booking-->>API: Trả completed_at đã ghi
        API-->>User: 200 OK
    else Ca đang thực hiện
        Booking->>DB: Ghi completed_at
        DB-->>Booking: Trả kết quả lưu
        opt Người thực hiện là quản trị viên
            Booking->>Booking: Ghi ID quản trị viên vào log
        end
        Booking-->>API: Trả mã lịch và completed_at
        API-->>User: 200 OK
    else Ca chưa bắt đầu hoặc đã hủy
        Booking-->>API: Từ chối hoàn thành
        API-->>User: 409 Conflict
    end
```

| Kết quả | Phản hồi API | Ý nghĩa với người thao tác |
| --- | --- | --- |
| Ca đã hoàn thành | `200 OK` | Nhận mã lịch và `completed_at`. |
| Không tìm thấy lịch trong phạm vi truy cập | `404 APPOINTMENT_NOT_FOUND` | Kiểm tra mã lịch hoặc người được phân công. |
| Ca chưa bắt đầu hoặc đã hủy | `409 APPOINTMENT_NOT_COMPLETABLE` | Lịch chưa đủ điều kiện để ghi nhận hoàn thành. |

#### 3.1.4. Hủy lịch

**Khách hàng hủy lịch của mình.** API: `PATCH /api/appointments/:appointment_id/cancel`.

1. Khách hàng chọn lịch cần hủy. Backend kiểm tra lịch có thuộc khách hàng đó hay không.
2. Khách được hủy nếu **ca chưa bắt đầu và chưa đến giờ kết thúc theo lịch**. Ví dụ, lịch 09:00–09:30 vẫn hủy được lúc 09:15 nếu kỹ thuật viên chưa bắt đầu.
3. Backend lưu giờ máy chủ vào `canceled_at`, giữ bản ghi lịch và giải phóng khoang, kỹ thuật viên và xe. API trả giờ hủy đã lưu, kể cả khi khách gửi lại yêu cầu.

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Khách hàng
    participant API as REST API
    participant Booking as Nghiệp vụ lịch hẹn
    participant DB as Cơ sở dữ liệu

    Customer->>API: Yêu cầu hủy lịch
    API->>Booking: Chuyển yêu cầu sau khi kiểm tra token và vai trò
    Booking->>DB: Tìm lịch của khách, khóa đại lý và đọc trạng thái
    DB-->>Booking: Trả dữ liệu lịch
    alt Lịch đã hủy
        Booking-->>API: Trả canceled_at đã ghi
        API-->>Customer: 200 OK
    else Ca chưa bắt đầu và còn trước giờ kết thúc
        Booking->>DB: Ghi canceled_at
        DB-->>Booking: Trả kết quả lưu
        Booking-->>API: Trả mã lịch và canceled_at
        API-->>Customer: 200 OK
    else Ca đã bắt đầu, đã hoàn thành hoặc đã hết giờ
        Booking-->>API: Từ chối hủy
        API-->>Customer: 409 Conflict
    end
```

| Kết quả | Phản hồi API | Ý nghĩa với khách hàng |
| --- | --- | --- |
| Lịch đã hủy | `200 OK` | Nhận mã lịch và `canceled_at`. |
| Không tìm thấy lịch của khách | `404 APPOINTMENT_NOT_FOUND` | Kiểm tra mã lịch đã gửi. |
| Lịch không còn được phép hủy | `409 APPOINTMENT_NOT_CANCELABLE` | Ca đã bắt đầu, đã hoàn thành hoặc đã tới giờ kết thúc theo lịch. |

Nếu khách chưa hủy và ca chưa bắt đầu, tài nguyên được giữ đến hết khung giờ đã đặt. Check-in, đánh dấu khách vắng mặt và giải phóng sớm do vắng mặt vẫn là các điểm để ngỏ.

### 3.2. Luồng danh mục

**Khách hàng tra cứu đại lý và loại dịch vụ trước khi đặt lịch.** Hai endpoint danh mục đều công khai. Khi gửi yêu cầu đặt lịch, ứng dụng dùng ID của đại lý và loại dịch vụ mà khách đã chọn.

| Endpoint | Dữ liệu trả về |
| --- | --- |
| `GET /api/dealerships` | ID, tên, địa chỉ và khu vực của từng đại lý. |
| `GET /api/service-types` | ID, tên và thời lượng chuẩn tính bằng phút của từng loại dịch vụ. |

1. **Tra cứu danh mục.** Khách mở màn hình chọn đại lý hoặc loại dịch vụ. Ứng dụng gọi endpoint tương ứng.
2. **Đọc dữ liệu.** Backend lấy danh sách đã yêu cầu từ cơ sở dữ liệu và sắp xếp theo ID tăng dần.
3. **Hiển thị lựa chọn.** API trả danh sách để khách chọn. Nếu danh mục chưa có dữ liệu, API trả danh sách rỗng.

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Khách hàng
    participant API as REST API
    participant DB as Cơ sở dữ liệu

    Customer->>API: Mở danh mục đại lý hoặc loại dịch vụ
    API->>DB: Đọc danh sách tương ứng
    alt Đọc thành công
        DB-->>API: Trả danh sách, có thể rỗng
        API-->>Customer: 200 OK và danh sách để chọn
    else Cơ sở dữ liệu tạm thời không khả dụng
        DB-->>API: Báo lỗi truy cập
        API-->>Customer: 503 DATABASE_UNAVAILABLE
    end
```

| Kết quả | Phản hồi API | Ý nghĩa với khách hàng |
| --- | --- | --- |
| Đọc danh mục thành công | `200 OK` | Ứng dụng hiển thị danh sách hoặc trạng thái danh mục trống. |
| Vượt giới hạn yêu cầu | `429 TOO_MANY_REQUESTS` | Chờ theo thời gian trong header `Retry-After` trước khi thử lại. |
| Cơ sở dữ liệu tạm thời không khả dụng | `503 DATABASE_UNAVAILABLE` | Danh mục tạm thời chưa tải được. |

### 3.3. Luồng tài khoản và xác thực

Khách hàng có thể tự đăng ký tài khoản. Khách hàng, kỹ thuật viên và quản trị viên đều đăng nhập qua cùng một endpoint. Khi đăng nhập thành công, ứng dụng nhận token và gửi kèm token đó trong các yêu cầu cần xác thực.

#### 3.3.1. Đăng ký tài khoản khách hàng

**`POST /api/auth/register` tạo tài khoản và hồ sơ khách hàng.**

1. Khách nhập họ tên, số điện thoại, mật khẩu và xác nhận mật khẩu.
2. Backend kiểm tra dữ liệu và số điện thoại đã được sử dụng hay chưa. Nếu có thể đăng ký, backend băm mật khẩu rồi tạo tài khoản và hồ sơ khách hàng trong cùng một giao dịch.
3. API trả ID tài khoản, ID khách hàng, họ tên và số điện thoại. Khách đăng nhập ở bước tiếp theo để lấy token.

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Khách hàng
    participant API as REST API
    participant DB as Cơ sở dữ liệu

    Customer->>API: Gửi thông tin đăng ký
    API->>API: Kiểm tra dữ liệu đăng ký
    API->>DB: Tra cứu số điện thoại
    DB-->>API: Trả kết quả tra cứu
    alt Số điện thoại có thể đăng ký
        API->>API: Băm mật khẩu
        API->>DB: Tạo tài khoản và hồ sơ khách hàng
        DB-->>API: Trả thông tin tài khoản vừa tạo
        API-->>Customer: 201 Created
    else Số điện thoại đã được sử dụng
        API-->>Customer: 409 ACCOUNT_CONFLICT
    end
```

| Kết quả | Phản hồi API | Ý nghĩa với khách hàng |
| --- | --- | --- |
| Tạo tài khoản thành công | `201 Created` | Có thể đăng nhập bằng tài khoản vừa tạo. |
| Dữ liệu đăng ký không hợp lệ | `400 VALIDATION_DTO_FAILED` | Kiểm tra các trường được nêu trong phản hồi. |
| Số điện thoại đã được sử dụng | `409 ACCOUNT_CONFLICT` | Yêu cầu không tạo được tài khoản với số điện thoại này. |

#### 3.3.2. Đăng nhập và xem danh tính hiện tại

- **`POST /api/auth/login`:** Người dùng nhập số điện thoại và mật khẩu. Backend kiểm tra thông tin đăng nhập, lấy vai trò từ các hồ sơ gắn với tài khoản, rồi trả token cùng thông tin người dùng nếu đăng nhập thành công.
- **`GET /api/auth/me`:** Ứng dụng gửi token để xem danh tính hiện tại. Sau khi kiểm tra token, API trả mã người dùng và danh sách vai trò lấy từ token.

```mermaid
sequenceDiagram
    autonumber
    actor User as Người dùng
    participant API as REST API
    participant DB as Cơ sở dữ liệu

    User->>API: Đăng nhập bằng số điện thoại và mật khẩu
    API->>DB: Đọc tài khoản và các hồ sơ liên quan
    DB-->>API: Trả kết quả tra cứu
    API->>API: Kiểm tra mật khẩu
    alt Thông tin đăng nhập hợp lệ
        API-->>User: 200 OK, token và thông tin người dùng
        opt Ứng dụng cần lấy danh tính hiện tại
            User->>API: Gọi GET /api/auth/me kèm token
            API->>API: Kiểm tra token
            API-->>User: 200 OK, mã người dùng và vai trò
        end
    else Sai số điện thoại hoặc mật khẩu
        API-->>User: 401 INVALID_CREDENTIALS
    end
```

| Endpoint và kết quả | Phản hồi API | Ý nghĩa với người dùng |
| --- | --- | --- |
| Đăng nhập thành công | `200 OK` | Ứng dụng nhận token Bearer có thời hạn một giờ và thông tin tài khoản. |
| Sai số điện thoại hoặc mật khẩu | `401 INVALID_CREDENTIALS` | Kiểm tra lại thông tin đăng nhập. |
| Vượt giới hạn đăng nhập | `429 TOO_MANY_ATTEMPTS` | Chờ theo thời gian trong header `Retry-After` trước khi thử lại. |
| Xem danh tính với token hợp lệ | `200 OK` | Ứng dụng nhận `user_id` và `roles`. |
| Xem danh tính với token thiếu, sai hoặc hết hạn | `401 UNAUTHORIZED` | Ứng dụng cần gửi token hợp lệ. |

<a id="mo-hinh-du-lieu-va-chong-trung-lich"></a>

## 4. Mô hình dữ liệu và chống trùng lịch

### 4.1. Mô hình dữ liệu và ERD

- **Tài khoản và vai trò.** `users` lưu thông tin tài khoản. `customers`, `technicians` và `admins` là các hồ sơ tương ứng của khách hàng, kỹ thuật viên và quản trị viên.
- **Cửa hàng sửa chữa phương tiện và khoang dịch vụ.** `dealerships` lưu thông tin các cửa hàng sửa chữa phương tiện. `zones` nhóm các cửa hàng theo khu vực. `service_bays` ghi nhận các khoang dịch vụ tại từng cửa hàng.
- **Dịch vụ và chuyên môn.** `service_types` lưu các loại dịch vụ và thời lượng chuẩn. `technician_service_types` ghi nhận kỹ thuật viên nào có thể thực hiện từng loại dịch vụ.
- **Lịch hẹn.** `appointments` lưu mỗi lần đặt dịch vụ, gồm khách hàng, biển số xe, loại dịch vụ, đại lý, khung giờ và tài nguyên được phân công. Bảng cũng lưu thời điểm bắt đầu, hoàn thành hoặc hủy khi có thao tác tương ứng.

![ERD của hệ thống đặt lịch dịch vụ ô tô, gồm 10 bảng và các khóa liên kết](assets/erd.svg)

**Ví dụ:** Một khách đặt lịch thay dầu hôm nay và kiểm tra phanh vào tuần sau. Hai lịch dùng chung hồ sơ khách hàng, còn mỗi lịch lưu loại dịch vụ, giờ hẹn và tài nguyên được phân công cho lần hẹn đó.

#### Các mối quan hệ giữa các bảng

| STT | Quan hệ | Số lượng và cách liên kết |
| ---: | --- | --- |
| 1 | Tài khoản và hồ sơ theo vai trò | Một tài khoản có thể có tối đa một hồ sơ khách hàng, một hồ sơ kỹ thuật viên và một hồ sơ quản trị viên. Mỗi hồ sơ thuộc đúng một tài khoản. Cột `user_id` trỏ tới `users.id` và có ràng buộc duy nhất trong từng bảng hồ sơ. |
| 2 | Khu vực và đại lý | Một khu vực có thể có nhiều đại lý. Mỗi đại lý thuộc đúng một khu vực qua `dealerships.zone_id`. |
| 3 | Đại lý và tài nguyên | Một đại lý có thể có nhiều khoang và nhiều kỹ thuật viên. Mỗi khoang hoặc kỹ thuật viên thuộc đúng một đại lý qua `dealership_id`. |
| 4 | Kỹ thuật viên và loại dịch vụ | Đây là quan hệ nhiều–nhiều qua `technician_service_types`. Khóa chính ghép `(technician_id, service_type_id)` bảo đảm mỗi cặp chuyên môn chỉ được lưu một lần. Backend kiểm tra cặp này khi phân công. |
| 5 | Khách hàng và lịch hẹn | Một khách hàng có thể đặt nhiều lịch. Mỗi lịch có đúng một khách hàng đứng tên qua `appointments.customer_id`. |
| 6 | Loại dịch vụ và lịch hẹn | Một loại dịch vụ có thể xuất hiện trong nhiều lịch. Mỗi lịch dành cho đúng một loại dịch vụ qua `appointments.service_type_id`. |
| 7 | Đại lý và lịch hẹn | Một đại lý có thể tiếp nhận nhiều lịch. Mỗi lịch diễn ra tại đúng một đại lý qua `appointments.dealership_id`. |
| 8 | Khoang, kỹ thuật viên và lịch hẹn | Mỗi khoang hoặc kỹ thuật viên có thể được phân công cho nhiều lịch. Mỗi lịch có đúng một khoang và một kỹ thuật viên. Hai khóa ngoại ghép dùng `dealership_id` cùng với `service_bay_id` hoặc `technician_id` để bảo đảm cả hai tài nguyên thuộc đại lý của lịch. |

**Cách lưu thông tin xe.** Bảng `appointments` lưu biển số đã chuẩn hóa trong cột `vehicle_license_plate`. Backend dùng giá trị này để nhận diện cùng một xe khi kiểm tra lịch chồng giờ giữa các đại lý.

[ERD nguồn](drafts/erd.mmd) · [Mô hình DBML](drafts/schema.dbml)

### 4.2. Cấu trúc các bảng

Mở [mô hình DBML](drafts/schema.dbml) trong DBML Diagram Preview để xem cấu trúc bảng và các đường liên kết. Bố cục được lưu trong [`schema.dbdiagram`](drafts/schema.dbdiagram).

![Sơ đồ cấu trúc các bảng và đường liên kết trong DBML Diagram Preview](assets/table.svg)

#### Các bảng và trường chính

Các bảng dùng `id` làm khóa chính tự sinh, ngoại trừ `technician_service_types`, dùng cặp mã kỹ thuật viên và mã loại dịch vụ làm khóa chính.

| Bảng | Mục đích | Trường chính | Khóa và liên kết |
| --- | --- | --- | --- |
| `zones` | Nhóm các cửa hàng sửa chữa phương tiện theo khu vực. | `id`, `name` | Tên khu vực là duy nhất. |
| `dealerships` | Lưu tên và địa chỉ từng cửa hàng. | `id`, `name`, `address`, `zone_id` | `zone_id` trỏ tới `zones.id`. |
| `service_bays` | Lưu các khoang phục vụ tại từng cửa hàng. | `id`, `code`, `dealership_id` | `dealership_id` trỏ tới `dealerships.id`. Mã khoang là duy nhất trong mỗi cửa hàng. |
| `service_types` | Lưu danh mục dịch vụ và thời lượng chuẩn tính bằng phút. | `id`, `name`, `duration_minutes` | Lịch hẹn và bảng chuyên môn tham chiếu `id`. |
| `users` | Lưu thông tin tài khoản dùng để đăng nhập. | `id`, `full_name`, `phone_number`, `password_hash` | Số điện thoại là duy nhất. Backend lưu giá trị băm của mật khẩu. |
| `customers` | Xác định tài khoản có thể đứng tên đặt lịch. | `id`, `user_id` | `user_id` trỏ tới `users.id` và là duy nhất trong bảng. |
| `technicians` | Lưu hồ sơ kỹ thuật viên và cửa hàng nơi họ làm việc. | `id`, `user_id`, `dealership_id`, `level` | `user_id` trỏ tới `users.id` và là duy nhất trong bảng. `dealership_id` trỏ tới `dealerships.id`. |
| `admins` | Xác định tài khoản có quyền quản trị. | `id`, `user_id` | `user_id` trỏ tới `users.id` và là duy nhất trong bảng. |
| `technician_service_types` | Ghi nhận loại dịch vụ mỗi kỹ thuật viên có thể thực hiện. | `technician_id`, `service_type_id` | Hai cột là khóa ngoại tới `technicians` và `service_types`, đồng thời tạo thành khóa chính ghép. |
| `appointments` | Lưu lịch hẹn, tài nguyên được phân công và các mốc xử lý. | `id`, `customer_id`, `vehicle_license_plate`, các trường phân công và mốc giờ bên dưới | Liên kết khách hàng, loại dịch vụ, cửa hàng, khoang và kỹ thuật viên. |

#### Chi tiết bảng `appointments`

| Cột | Kiểu dữ liệu | Bắt buộc | Ý nghĩa |
| --- | --- | :---: | --- |
| `id` | `integer` | Có | Mã lịch hẹn, tự sinh khi tạo. |
| `customer_id` | `integer` | Có | Khách hàng đứng tên lịch, tham chiếu `customers.id`. |
| `vehicle_license_plate` | `varchar(32)` | Có | Biển số đã chuẩn hóa của xe cần làm dịch vụ. |
| `service_type_id` | `integer` | Có | Loại dịch vụ đã chọn, tham chiếu `service_types.id`. |
| `dealership_id` | `integer` | Có | Cửa hàng thực hiện dịch vụ, tham chiếu `dealerships.id`. |
| `service_bay_id` | `integer` | Có | Khoang được phân công. Cùng `dealership_id`, cột này tham chiếu `service_bays(dealership_id, id)`. |
| `technician_id` | `integer` | Có | Kỹ thuật viên được phân công. Cùng `dealership_id`, cột này tham chiếu `technicians(dealership_id, id)`. |
| `scheduled_start_at` | `timestamptz(6)` | Có | Giờ bắt đầu đã đặt. |
| `scheduled_end_at` | `timestamptz(6)` | Có | Giờ kết thúc đã đặt, tính từ giờ bắt đầu và thời lượng dịch vụ tại thời điểm đặt. |
| `started_at` | `timestamptz(6)` | Không | Giờ thực tế khi kỹ thuật viên bắt đầu dịch vụ. Mặc định `NULL`. |
| `completed_at` | `timestamptz(6)` | Không | Giờ kỹ thuật viên hoặc quản trị viên ghi nhận hoàn thành. Mặc định `NULL`. |
| `canceled_at` | `timestamptz(6)` | Không | Giờ khách hàng hủy lịch. Mặc định `NULL`. |
| `created_at` | `timestamptz(6)` | Có | Thời điểm cơ sở dữ liệu tạo bản ghi, mặc định `CURRENT_TIMESTAMP`. |

**Ví dụ:** Một lịch đã đặt từ **09:00 đến 09:30** có thể bắt đầu lúc **09:05** và hoàn thành lúc **09:25**. Hai cột `scheduled_*` giữ giờ đã đặt, còn `started_at` và `completed_at` lưu giờ thực tế.

### 4.3. Ràng buộc dữ liệu

#### Dữ liệu hợp lệ khi lưu

| Quy tắc | Cơ sở dữ liệu thực thi thế nào |
| --- | --- |
| Lịch phải tham chiếu đến dữ liệu có thật | Khóa ngoại yêu cầu khách hàng, loại dịch vụ và cửa hàng trên lịch đều có bản ghi tương ứng. |
| Khoang và kỹ thuật viên phải thuộc cửa hàng đã chọn | Hai khóa ngoại ghép kiểm tra cặp `(dealership_id, service_bay_id)` và `(dealership_id, technician_id)`. Ví dụ, lịch ở cửa hàng A dùng mã khoang của cửa hàng B sẽ bị từ chối dù mã khoang đó tồn tại. |
| Thời lượng và khung giờ phải hợp lệ | `CHECK` yêu cầu `duration_minutes > 0` và `scheduled_end_at > scheduled_start_at`. |
| Dữ liệu cần định danh phải duy nhất | Số điện thoại là duy nhất trong `users`. Mỗi loại hồ sơ vai trò có tối đa một bản ghi cho mỗi `user_id`. Mã khoang là duy nhất trong từng cửa hàng. Tên dịch vụ là duy nhất sau khi bỏ khoảng trắng ở hai đầu và bỏ phân biệt chữ hoa, chữ thường. Cặp kỹ thuật viên và loại dịch vụ là khóa chính ghép của bảng chuyên môn. |

Prisma schema thể hiện các khóa, quan hệ và trường bắt buộc. Các migration SQL bổ sung các kiểm tra `CHECK`, chỉ mục duy nhất trên tên dịch vụ đã chuẩn hóa và ràng buộc chống trùng lịch.

#### Lịch nào bị coi là trùng giờ?

PostgreSQL áp dụng ba ràng buộc `EXCLUDE USING gist` cho các lịch chưa hủy. Hai lịch bị chặn nếu khoảng giữ chỗ chồng lên nhau và có cùng **khoang**, cùng **kỹ thuật viên** hoặc cùng **biển số đã chuẩn hóa**. Quy tắc theo biển số áp dụng cả khi hai lịch ở hai cửa hàng khác nhau.

| Tình trạng lịch | Khoảng thời gian được xét |
| --- | --- |
| Chưa hoàn thành hoặc hoàn thành đúng giờ, trễ giờ | Từ `scheduled_start_at` đến `scheduled_end_at`. |
| Hoàn thành sớm | Từ `scheduled_start_at` đến `completed_at`. Nếu mốc hoàn thành bằng hoặc trước giờ bắt đầu, khoảng giữ chỗ là rỗng. |
| Đã hủy | Bản ghi vẫn được giữ để tra cứu. Ràng buộc chống trùng chỉ xét các lịch có `canceled_at IS NULL`. |

Các khoảng có dạng **`[bắt đầu, kết thúc)`**. Ví dụ, khoang được đặt **09:00–09:30** có thể nhận lịch mới từ **09:30**. Nếu ca hoàn thành lúc **09:25**, phần giờ còn lại được giải phóng từ **09:25**.

#### Kiểm tra nghiệp vụ ở backend

Khi đặt lịch, backend chuẩn hóa biển số, kiểm tra giờ mở cửa và dùng `technician_service_types` để xác nhận kỹ thuật viên có chuyên môn cho dịch vụ được yêu cầu. Khi ca đang làm kéo dài, backend ước tính khoang và kỹ thuật viên còn bận bao lâu để xét yêu cầu đặt lịch mới. Quy tắc này được mô tả ở mục 3.1.2. Chỉ mục khả dụng hỗ trợ các truy vấn tìm lịch theo tài nguyên và các ca đang thực hiện.

### 4.4. Xử lý đặt lịch đồng thời

**Ví dụ:** Hai khách đặt hai xe khác nhau vào khung **09:00–09:30** tại cùng một cửa hàng. Cửa hàng chỉ còn một khoang phù hợp và có đủ kỹ thuật viên. Giả sử yêu cầu A lấy được khóa trước.

```mermaid
sequenceDiagram
    autonumber
    participant A as Giao dịch A
    participant DB as Cơ sở dữ liệu
    participant B as Giao dịch B

    A->>DB: Lấy khóa của cửa hàng
    DB-->>A: Cấp khóa cho A
    B->>DB: Xin khóa của cùng cửa hàng
    Note over DB,B: B chờ khóa trước khi đọc lịch
    A->>DB: Đọc lịch và tìm khoang, kỹ thuật viên rảnh
    DB-->>A: Còn một khoang và kỹ thuật viên phù hợp
    A->>DB: Lưu lịch và hoàn tất giao dịch
    DB-->>A: Giao dịch thành công, khóa được nhả
    DB-->>B: Cấp khóa cho B
    B->>DB: Đọc lịch sau khi lấy khóa
    DB-->>B: Khoang đã được A đặt trong khung giờ này
    B->>DB: Kết thúc giao dịch do hết khoang
    Note over A,B: API trả 201 cho A và 409 SLOT_UNAVAILABLE cho B
```

1. **Khóa trước khi đọc lịch.** Backend lấy khóa theo mã cửa hàng bằng `pg_advisory_xact_lock`. Các yêu cầu tại cùng cửa hàng lần lượt vào đoạn kiểm tra và ghi lịch. Khóa được giải phóng khi giao dịch kết thúc.
2. **Kiểm tra và lưu trong cùng giao dịch.** Sau khi lấy khóa, backend kiểm tra lịch của xe, tìm khoang và kỹ thuật viên rảnh, rồi lưu lịch nếu đủ điều kiện. Yêu cầu B đọc dữ liệu sau khi A đã lưu nên thấy khoang vừa được đặt. Nếu cửa hàng vẫn còn cặp tài nguyên khác phù hợp thì B vẫn có thể đặt lịch.
3. **Chặn xung đột giữa các cửa hàng.** Hai yêu cầu ở hai cửa hàng lấy hai khóa khác nhau. Nếu cả hai cùng đặt một xe vào khung giờ chồng lấn, ràng buộc theo biển số bảo đảm tối đa một lịch được lưu. Backend trả `409 VEHICLE_ALREADY_BOOKED` cho yêu cầu gặp xung đột.

Bộ kiểm thử tích hợp bao gồm các tình huống nhiều yêu cầu cùng tranh khoang, cùng tranh kỹ thuật viên, gửi lặp cho cùng một xe và đặt cùng một xe ở hai cửa hàng.

<a id="lua-chon-cong-nghe"></a>

## 5. Lựa chọn công nghệ

### 5.1. Backend và cơ sở dữ liệu

| Công nghệ | Vai trò và lý do lựa chọn |
| --- | --- |
| **TypeScript và Node.js** | TypeScript giúp kiểm tra kiểu của dữ liệu truyền giữa controller, service và model khi biên dịch. Node.js chạy một ứng dụng gồm cả ba nhóm chức năng, phù hợp với luồng API chủ yếu đọc và ghi cơ sở dữ liệu. |
| **Express** | Cung cấp REST API. Router gom các endpoint theo nhóm lịch hẹn, danh mục và tài khoản. Middleware cho phép áp dụng xác thực, kiểm tra quyền và kiểm tra đầu vào theo từng route, để service tập trung vào quy tắc nghiệp vụ. |
| **Zod** | Kiểm tra dữ liệu HTTP khi chạy, chẳng hạn định dạng biển số và giờ bắt đầu. Service nhận dữ liệu đã qua bước kiểm tra và tiếp tục áp dụng các quy tắc như giờ mở cửa hoặc khả dụng của tài nguyên. |
| **PostgreSQL** | Lưu lịch và các liên kết với khách hàng, cửa hàng, khoang và kỹ thuật viên. Giao dịch và khóa theo cửa hàng bảo vệ bước kiểm tra rồi ghi lịch. Kiểu khoảng thời gian và ràng buộc loại trừ cho phép cơ sở dữ liệu chặn lịch chồng giờ trên cùng tài nguyên, kể cả khi một xe được đặt đồng thời ở hai cửa hàng. |
| **Prisma** | Sinh client có kiểu từ schema, giúp truy vấn quan hệ và truyền cùng một giao dịch cho các thao tác đặt lịch. Các ràng buộc loại trừ và chỉ mục có điều kiện được khai báo trong migration SQL để giữ đúng hành vi của PostgreSQL. |
| **`jose`** | Ký và kiểm tra JWT dùng làm token truy cập. Middleware dùng thông tin định danh và vai trò từ token để xử lý các route được bảo vệ, còn service kiểm tra quyền trên bản ghi lịch cụ thể. |

### 5.2. Chạy thử API và kiểm thử

| Công nghệ | Vai trò và lý do lựa chọn |
| --- | --- |
| **OpenAPI, Swagger UI và cURL** | OpenAPI mô tả đầu vào, phản hồi và cách gửi token cho từng endpoint. Swagger UI và cURL cho phép người chấm gọi REST API trực tiếp để thử luồng đặt lịch. |
| **Docker Compose** | Khởi động PostgreSQL cục bộ cho phát triển và kiểm thử bằng cấu hình riêng. Môi trường test có cơ sở dữ liệu và volume riêng để các ca kiểm thử tạo, đọc và dọn dữ liệu độc lập với môi trường phát triển. |
| **Vitest và `node:test`** | Vitest chạy unit test cho quy tắc nghiệp vụ và integration test qua API với PostgreSQL. Bộ integration test kiểm tra cả trường hợp nhiều yêu cầu cùng tranh tài nguyên, nơi kết quả phụ thuộc vào giao dịch và ràng buộc cơ sở dữ liệu. `node:test` chạy các bài kiểm tra cấu hình môi trường và hợp đồng phản hồi chung. |

<a id="observability-hieu-nang-va-do-tin-cay"></a>

## 6. Observability, hiệu năng và độ tin cậy

### 6.1. Observability

**Log HTTP.** Khi phản hồi của một yêu cầu dưới `/api` hoàn tất, backend ghi một dòng JSON ra stdout. Log có mã yêu cầu, phương thức, đường dẫn đã chuẩn hóa, mã HTTP, mã lỗi nếu có và thời gian xử lý.

**Cách tra một yêu cầu.** Backend tự tạo `request_id` và trả mã này trong header `X-Request-Id`. Khi khách báo lỗi, người vận hành dùng mã đó để tìm dòng log tương ứng. Dữ liệu đầu vào chỉ được ghi ở các route lịch hẹn đã bật tính năng này và sau khi qua kiểm tra. Biển số, số điện thoại và mật khẩu được che trong phần dữ liệu đầu vào ghi log.

**Log nghiệp vụ.** Backend ghi cảnh báo dạng văn bản khi một ca bắt đầu trễ có thể ảnh hưởng đến các lịch sau. Khi quản trị viên đóng ca lần đầu, backend cũng ghi mã lịch hẹn và mã người thực hiện.

### 6.2. Hiệu năng và khả năng mở rộng

**Thu hẹp dữ liệu cần đọc khi tìm tài nguyên.** Backend lấy những lịch có thể ảnh hưởng đến khung giờ yêu cầu, gồm lịch còn chồng giờ theo kế hoạch và ca đang thực hiện có thể kéo dài. Các chỉ mục có điều kiện hỗ trợ hai nhóm dữ liệu này cho khoang và kỹ thuật viên. Điều kiện chỉ mục loại các lịch đã hủy.

**Phép đo truy vấn tìm khoang.** Kết quả dưới đây từ phép đo thăm dò bằng `EXPLAIN ANALYZE` trên PostgreSQL cục bộ với **50.000 lịch giả**, 10 cửa hàng và 5 khoang mỗi cửa hàng. Dữ liệu đã nằm trong bộ nhớ đệm và chưa có ca đang thực hiện. Phép đo dùng SQL viết tay tương đương phần truy vấn đang xét.

| Cấu hình chỉ mục | Số dòng bị bộ lọc loại | Thời gian thực thi ghi nhận |
| --- | ---: | ---: |
| Chỉ mục tạo bởi ràng buộc chống trùng | 4.995 | 0,37–0,60 ms |
| Thêm chỉ mục theo khoang và giờ kết thúc | 4.995 | 0,67 ms |
| Thêm tiếp chỉ mục cho ca đang thực hiện | 385 | 0,06 ms |

Khi dùng cả hai chỉ mục, số dòng bị bộ lọc loại giảm từ **4.995 xuống 385** trong phép đo truy vấn này.

**Phạm vi khóa và giới hạn tốc độ.** Khóa theo cửa hàng cho phép các cửa hàng khác nhau xử lý yêu cầu đặt lịch song song. Tại cùng một cửa hàng, yêu cầu phải chờ giao dịch đang giữ khóa kết thúc. Bộ đếm giới hạn tốc độ nằm trong bộ nhớ của từng tiến trình và được đặt lại khi tiến trình khởi động lại.

### 6.3. Độ tin cậy

| Tình huống | Hành vi hiện tại |
| --- | --- |
| Hai yêu cầu cùng tranh tài nguyên | Backend kiểm tra và ghi lịch trong giao dịch có khóa theo cửa hàng. Ràng buộc cơ sở dữ liệu bảo vệ lần ghi cuối. API trả `409` nếu tài nguyên đã hết hoặc xe đã có lịch chồng giờ. |
| Cơ sở dữ liệu tạm thời không khả dụng hoặc giao dịch đặt lịch hết thời gian chờ | API trả `503 DATABASE_UNAVAILABLE`. Giao dịch thất bại được hoàn tác, và API chỉ trả lịch mới sau khi ghi thành công. |
| Người dùng gửi lại thao tác bắt đầu, hoàn thành hoặc hủy | Nếu thao tác đã được ghi và lịch vẫn thỏa điều kiện trả lại kết quả, API trả mốc giờ cũ. Với thao tác bắt đầu, điều này áp dụng khi ca vẫn đang thực hiện. |
| Khách gửi lại yêu cầu tạo lịch | Ràng buộc chống chồng giờ ngăn tạo thêm lịch cho cùng xe ở cùng khung giờ. Nếu phản hồi ban đầu bị mất, yêu cầu tạo lại có thể nhận `409 VEHICLE_ALREADY_BOOKED`. |

`GET /health` cho biết tiến trình API đang phản hồi. Kiểm thử tích hợp bao phủ các ca tranh khoang, tranh kỹ thuật viên, đặt cùng một xe ở hai cửa hàng và hết thời gian giao dịch khi chờ khóa.

<a id="genai-trong-giai-doan-thiet-ke"></a>

## 7. GenAI trong giai đoạn thiết kế

### 7.1. Cách tôi làm việc với AI

Tôi dùng AI để làm rõ các điểm đề bài để ngỏ, so sánh phương án thiết kế và đặt ra các tình huống cần kiểm thử. Với mỗi câu hỏi, tôi đưa bối cảnh của Scenario A và yêu cầu AI giải thích tác động lên luồng đặt lịch. Tôi xem lại từng đề xuất, quyết định quy tắc nào áp dụng trong bài nộp và ghi lại lý do. Ví dụ, yêu cầu kiểm tra khoang và kỹ thuật viên trong toàn bộ thời lượng đến từ đề bài, còn giờ mở cửa chung và thời lượng chuẩn theo loại dịch vụ là các quyết định của dự án.

### 7.2. Các quyết định có AI hỗ trợ

| Câu hỏi thiết kế | AI đã hỗ trợ gì? | Quyết định và lý do |
| --- | --- | --- |
| **Ai có thể đặt lịch?** | AI làm rõ hai cách hiểu từ “user” trong đề: khách tự đặt hoặc nhân viên đặt hộ. AI đề xuất luồng tự đặt và chỉ ra những câu hỏi về quyền và việc chọn hồ sơ khách hàng nếu hỗ trợ đặt hộ. | Tôi chọn **khách hàng tự đặt lịch**. Luồng này đáp ứng cả ba yêu cầu cốt lõi và cho phép tập trung kiểm thử việc phân công khoang và kỹ thuật viên. |
| **Hai yêu cầu cùng tranh một tài nguyên thì xử lý thế nào?** | Phương án ban đầu là thử chọn lại tài nguyên một lần khi ghi lịch bị xung đột. AI hỗ trợ so sánh cách thử lại với việc lấy khóa trước khi đọc lịch. | Tôi chốt **khóa theo cửa hàng**, rồi kiểm tra khả dụng và ghi lịch trong cùng giao dịch. Yêu cầu lấy khóa sau sẽ thấy lịch vừa được lưu và có thể chọn tài nguyên khác nếu còn chỗ. Tôi giữ ràng buộc theo biển số ở cơ sở dữ liệu để chặn trùng xe giữa các cửa hàng. |
| **Trình bày kiến trúc ở mức nào?** | Bản sơ đồ đầu tiên do AI soạn tập trung vào các lớp mã nguồn và tên công nghệ. Khi xem lại, tôi thấy sơ đồ chưa thể hiện rõ ranh giới hệ thống và các nhóm chức năng. | Tôi yêu cầu tách thành **sơ đồ tổng thể** và **sơ đồ bên trong backend**. Bản tổng thể cho thấy các thành phần và vai trò. Bản chi tiết thể hiện chiều yêu cầu, chiều phản hồi và đánh số các bước để đối chiếu với bảng mô tả. |

### 7.3. Cách kiểm chứng thiết kế

Tôi đối chiếu sơ đồ và các quy tắc ghi trong tài liệu với cấu trúc dữ liệu, migration và hành vi thực tế của API. Với luồng đồng thời, các ca kiểm thử tách riêng hai trường hợp **thiếu khoang** và **thiếu kỹ thuật viên**. Trong cấu hình có hai khoang và đủ kỹ thuật viên, năm yêu cầu đồng thời chỉ tạo được hai lịch. Khi chỉ có một kỹ thuật viên phù hợp, năm yêu cầu chỉ tạo được một lịch. Một ca kiểm thử khác gửi yêu cầu cho cùng một xe ở hai cửa hàng và kiểm tra chỉ một lịch được tạo.

Các kiểm tra này giúp tôi đánh giá thiết kế bằng kết quả mà hệ thống phải bảo đảm, từ số lịch được tạo khi tranh tài nguyên đến mã lỗi trả về cho yêu cầu còn lại.
