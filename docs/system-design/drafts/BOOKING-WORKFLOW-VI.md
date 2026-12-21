# Luồng nghiệp vụ đặt lịch của đề A

## Task · Mục tiêu

Xây dựng ứng dụng để người dùng chủ động đặt lịch bảo dưỡng hoặc sửa chữa xe tại đại lý. Ứng dụng thay tổng đài viên tiếp nhận yêu cầu, kiểm tra khoang dịch vụ và kỹ thuật viên phù hợp có cùng rảnh trong suốt khung giờ cần đặt hay không, rồi xác nhận và lưu lịch nếu đủ điều kiện.

## Quy trình đặt lịch thủ công hiện tại

**Ví dụ minh họa.** Khách gọi điện cho đại lý, cho biết xe cần làm dịch vụ, loại dịch vụ và giờ mong muốn. Nhân viên tự đối chiếu lịch của các khoang dịch vụ và kỹ thuật viên đủ chuyên môn, chẳng hạn trên bảng tính hoặc lịch dùng chung. Khách có thể giữ máy hoặc chờ nhân viên gọi lại. Nếu khung giờ phù hợp, nhân viên xác nhận với khách và ghi lại lịch hẹn. Nếu giờ đó đã kín, nhân viên hỏi khách có muốn thử giờ khác không.

Đề bài gọi quy trình cũ là *manual booking system*. Cuộc gọi, bảng tính và việc trao đổi giờ khác là các chi tiết minh họa.

### Luồng xử lý và các nhánh quyết định

```mermaid
flowchart TD
    A["Khách gọi điện và nêu xe, dịch vụ, giờ mong muốn"] --> B["Nhân viên tra lịch khoang và kỹ thuật viên đủ chuyên môn"]
    B --> C{"Cả hai cùng rảnh suốt khung giờ?"}
    C -->|Có| D["Nhân viên xác nhận với khách và ghi lịch hẹn"]
    C -->|Không| E["Nhân viên báo giờ đã kín và hỏi về giờ khác"]
    E --> F{"Khách muốn thử giờ khác?"}
    F -->|Có| B
    F -->|Không| G["Kết thúc mà chưa đặt lịch"]
```

### Trao đổi giữa khách hàng và nhân viên

```mermaid
sequenceDiagram
    actor K as Khách hàng
    participant N as Nhân viên đại lý
    participant L as Lịch dùng chung

    K->>N: Gọi điện, nêu xe, dịch vụ và giờ mong muốn
    N->>L: Tra lịch khoang dịch vụ và kỹ thuật viên đủ chuyên môn
    L-->>N: Các khung giờ còn trống của từng tài nguyên
    Note over N: Đối chiếu xem cả hai có cùng rảnh suốt thời lượng dịch vụ

    alt Đủ tài nguyên cho giờ mong muốn
        N-->>K: Xác nhận giờ hẹn
        N->>L: Ghi lịch hẹn và tài nguyên được phân công
    else Giờ mong muốn không khả dụng
        N-->>K: Báo giờ đã kín và hỏi có muốn thử giờ khác không
        opt Khách chọn giờ khác
            K->>N: Nêu giờ mới để nhân viên tra lại
        end
    end
```

## Yêu cầu cốt lõi của hệ thống đặt lịch (Core Requirements)


### 1. Tiếp nhận yêu cầu đặt lịch

Người dùng có thể gửi yêu cầu đặt lịch với bốn thông tin:

- **Xe** cần làm dịch vụ.
- **Loại dịch vụ** cần thực hiện.
- **Đại lý** nơi thực hiện dịch vụ.
- **Giờ bắt đầu** mong muốn.

### 2. Kiểm tra khả dụng trước khi xác nhận

Trước khi xác nhận, hệ thống kiểm tra tại đại lý đã chọn xem có đủ cả hai điều kiện:

- Một **khoang dịch vụ** còn trống.
- Một **kỹ thuật viên** có đủ chuyên môn cho loại dịch vụ và còn rảnh.

Cả hai phải cùng rảnh trong **toàn bộ thời lượng dịch vụ**, tính từ giờ bắt đầu mong muốn.

### 3. Lưu lịch hẹn đã xác nhận

Khi đặt lịch thành công, hệ thống lưu một lịch hẹn (*Appointment*) có **giờ bắt đầu và giờ kết thúc**. Khung giờ này ghi nhận:

- **Khoang dịch vụ** được dành cho lịch hẹn.
- **Kỹ thuật viên** được phân công thực hiện dịch vụ.
- **Khách hàng** đứng tên lịch hẹn.

Lịch hẹn cũng liên kết với **xe** được đặt dịch vụ, theo yêu cầu của đề.

## Lưu đồ hệ thống đặt lịch mới

```mermaid
flowchart TD
    A["Người dùng chọn xe, dịch vụ, đại lý và giờ mong muốn"] --> B["Người dùng gửi yêu cầu đặt lịch"]
    B --> C["Hệ thống xác định khung giờ theo thời lượng dịch vụ"]
    C --> D{"Có khoang và kỹ thuật viên đủ chuyên môn cùng rảnh suốt khung giờ?"}
    D -->|Có| E["Hệ thống lưu khung giờ hẹn cùng khoang, kỹ thuật viên, khách hàng và xe"]
    E --> H{"Kết quả lưu lịch"}
    H -->|Thành công| F["Hệ thống xác nhận lịch hẹn cho người dùng"]
    H -->|Xung đột tài nguyên| G
    D -->|Không| G["Báo giờ không khả dụng (gợi ý giờ gần nhất: phát triển trong tương lai)"]
```

## Câu hỏi và quyết định nghiệp vụ

| Câu hỏi | Ghi chú thảo luận | Chốt | Giải thích |
|---|---|---|---|
| Ai có thể gửi yêu cầu đặt lịch? | Bài nộp chỉ triển khai luồng khách hàng tự đặt lịch. Nhân viên đặt hộ là hướng mở rộng sau bài nộp. | Đã chốt | **Lý do được thảo luận trước khi chốt.** Mình đề xuất chỉ triển khai luồng khách hàng tự đặt lịch. Luồng nhân viên đặt hộ có thể ghi vào phần mở rộng sau bài nộp. Đây là đề xuất về phạm vi, vì đề dùng từ user và để mở vai trò cụ thể.<br><br>Luồng tự đặt đã đủ để thể hiện cả ba yêu cầu cốt lõi: tiếp nhận yêu cầu, kiểm tra khoang và kỹ thuật viên rảnh trong toàn bộ thời lượng, rồi lưu lịch hẹn đã xác nhận. Thêm luồng đặt hộ sẽ phát sinh câu hỏi về việc nhân viên chọn khách hàng nào và ai được phép đặt thay. Với thời gian có hạn, mình sẽ dùng phần công sức đó để kiểm thử hai ca tranh chấp riêng: cùng khoang nhưng khác kỹ thuật viên, và cùng kỹ thuật viên nhưng khác khoang. Hai ca này giúp bạn chứng minh tính đúng đắn của thiết kế và giải thích cách bạn kiểm chứng đầu ra của AI. |
| Xác định thời lượng dịch vụ như thế nào? | Mỗi loại dịch vụ có một thời lượng chuẩn tính bằng phút trong danh mục dịch vụ. Backend lấy thời lượng này, cộng vào giờ bắt đầu mong muốn để tính giờ kết thúc và lưu cả hai mốc giờ khi xác nhận lịch. | Đã chốt | Ví dụ, thay dầu 45 phút bắt đầu lúc 09:00 cần cả khoang và kỹ thuật viên rảnh đến 09:45. Nếu thời lượng trong danh mục đổi sau đó, lịch đã xác nhận vẫn giữ khung giờ đã lưu. |
| Làm sao biết kỹ thuật viên đủ chuyên môn? | Khai báo sẵn các loại dịch vụ mỗi kỹ thuật viên được phân công thực hiện. Backend lọc kỹ thuật viên tại đại lý đã chọn theo loại dịch vụ yêu cầu, rồi kiểm tra họ có rảnh trong toàn bộ khung giờ hay không. | Đã chốt | Một kỹ thuật viên có thể làm nhiều loại dịch vụ và mỗi loại dịch vụ có thể do nhiều kỹ thuật viên thực hiện. Ví dụ, khi khách đặt lịch thay dầu, kỹ thuật viên chỉ làm dịch vụ lốp không đủ điều kiện dù đang rảnh. |
| Mẫu xe có ảnh hưởng đến thời lượng hoặc chuyên môn không? | Trong phạm vi bài nộp, kỹ thuật viên đủ chuyên môn cho một loại dịch vụ có thể làm dịch vụ đó trên mọi xe trong hệ thống. Mỗi loại dịch vụ dùng cùng một thời lượng chuẩn cho mọi xe. | Đã chốt | Giả định này giữ phạm vi vừa với thời gian làm bài. Ví dụ, thay nhớt 1 phút và đảo lốp 3 phút minh họa rằng thời lượng có thể khác giữa các dịch vụ. Hai con số này chưa phải thời lượng của dữ liệu mẫu. |
| Làm sao biết khoang và kỹ thuật viên đang rảnh? | Kiểm tra riêng từng tài nguyên tại đại lý đã chọn dựa trên các lịch hẹn đã xác nhận. Một khoang và một kỹ thuật viên đủ chuyên môn phải cùng rảnh suốt khung giờ yêu cầu. Lịch mới có thể bắt đầu đúng lúc lịch trước kết thúc. Ca làm và giờ nghỉ riêng của kỹ thuật viên là hướng mở rộng. | Đã chốt | Ví dụ, lịch 09:00–09:45 xung đột với yêu cầu 09:30–10:15 trên cùng tài nguyên. Hai lịch có thể nối tiếp tại 09:45. |
| Giờ mở cửa và đóng cửa ảnh hưởng thế nào đến lịch hẹn? | Cả lịch đặt trực tiếp và giờ thay thế được gợi ý (tính năng trong tương lai) phải nằm trọn trong giờ làm việc của xưởng. Nếu hôm đó hết khung giờ phù hợp, tiếp tục tìm vào ngày xưởng mở cửa kế tiếp. | Đã chốt | Ví dụ, nếu xưởng đóng lúc 17:00 và dịch vụ mất 45 phút, 16:15 là giờ bắt đầu muộn nhất, với điều kiện khoang và kỹ thuật viên còn rảnh. |
| Dùng lịch làm việc chung hay riêng cho từng đại lý? | Tất cả đại lý mở xưởng từ 07:30 đến 17:00, thứ Hai đến thứ Bảy, và nghỉ Chủ nhật. | Đã chốt | Lịch chung tập trung công sức vào kiểm tra tài nguyên và các ca sát giờ đóng cửa. |
| Có cần phân loại khoang theo dịch vụ không? | Dùng khoang đa năng. Mọi khoang tại đại lý đã chọn đều hỗ trợ các dịch vụ trong danh mục mẫu. Nếu bổ sung dịch vụ cần thiết bị chuyên dụng, có thể khai báo những dịch vụ mà mỗi khoang hỗ trợ. | Đã chốt | Đề yêu cầu kiểm tra khoang còn rảnh và để mở việc phân loại khoang. Giả định này giúp dành thời gian kiểm thử hai yêu cầu cùng tranh một khoang hoặc một kỹ thuật viên. |
| Chọn ai khi có nhiều kỹ thuật viên đủ điều kiện? | Chọn ngẫu nhiên, xác suất đều, trong số kỹ thuật viên đủ chuyên môn và rảnh suốt khung giờ. Khoang trống cũng chọn như vậy. | Đã chốt | Thay quy tắc cũ (ít phút được xếp nhất, rồi lâu chưa được phân công). Khi nhiều request đến cùng lúc, quy tắc cố định khiến tất cả chọn cùng một người và dễ trùng; chọn ngẫu nhiên phân tán lựa chọn và không cần truy vấn thống kê. Đổi lại, khối lượng việc không được chia đều có chủ đích. Ràng buộc trong database và một lần thử lại vẫn giữ. |
| Xử lý thế nào nếu cặp tài nguyên vừa chọn bị đặt trước? | Ngăn từ trước: khoá theo đại lý rồi mới tìm tài nguyên rảnh và lưu, nên các lượt đặt cùng đại lý xử lý lần lượt. Ràng buộc database là lớp chặn cuối. | Đã chốt | Thay quy tắc cũ "thử phân bổ lại một lần". Với khoá, còn tài nguyên phù hợp thì khách đặt được. |
| Hệ thống phản hồi thế nào nếu không thể đặt vào giờ mong muốn? | Báo giờ đó không khả dụng. **Tính năng trong tương lai, chưa làm:** gợi ý một giờ khả dụng gần nhất sau giờ yêu cầu nếu tìm được. Giữ nguyên đại lý, xe và dịch vụ. Tìm trong giờ làm việc mà không giới hạn số ngày. Gợi ý không giữ chỗ và phải được kiểm tra lại khi khách chọn. | Đã chốt | Khách có một lựa chọn cụ thể để tiếp tục. Nếu không có gợi ý, khách vẫn có thể chọn lại. |
| Khách có thể hủy lịch đã xác nhận không? | Khách hủy được lịch của mình khi dịch vụ chưa bắt đầu và còn trước giờ kết thúc theo lịch, kể cả đã qua giờ bắt đầu. Đúng hoặc sau giờ kết thúc thì không. Backend ghi thời điểm hủy, giữ bản ghi và giải phóng khoang, kỹ thuật viên, xe ngay. | Đã chốt | Thay quy tắc cũ "chỉ trước giờ bắt đầu": khách báo không đến được thì phần giờ còn lại được nhả cho người khác. Sau giờ kết thúc không còn gì để nhả, và giữ lịch nguyên để phân biệt "không đến" với "đã hủy". |
| Xử lý thế nào nếu khách không đến sau khi đã xác nhận lịch? | Đề xuất giữ khoang dịch vụ và kỹ thuật viên đến hết khung giờ đã đặt. Ghi nhận khách đã đến, đánh dấu *no-show* và giải phóng tài nguyên sớm là các hướng mở rộng. | Chưa chốt | Đề tập trung vào luồng đặt và xác nhận lịch. Ví dụ, nếu khách không đến lịch 09:00–09:45, hai tài nguyên vẫn được dành đến 09:45. |
| Khách đến trễ thì được bắt đầu đến lúc nào? | Được bắt đầu khi còn trước giờ kết thúc theo lịch. Đúng hoặc sau giờ đó thì từ chối, khách phải đặt lịch mới. | Đã chốt | Khung giờ đã đặt là phần tài nguyên giữ cho khách. Ví dụ, lịch 09:00–10:00 bắt đầu được lúc 09:59, không được lúc 10:00. |
| Ca bắt đầu trễ đè lên lịch sau thì sao? | Vẫn cho bắt đầu. Lịch sau chấp nhận bị trễ dù khách đến đúng giờ. Backend ghi log cảnh báo kèm các lịch bị ảnh hưởng. Đổi khoang hoặc kỹ thuật viên và thông báo khách là hướng mở rộng. | Đã chốt | Xe đã ở xưởng và nhân viên sắp xếp được theo tình hình thực tế. Ví dụ, ca 09:00–10:00 bắt đầu 09:40 dự kiến xong 10:40, lịch 10:15 đã đặt từ trước sẽ trễ. |
| Ai quyết định có làm ca đến trễ khi còn lịch sau? | Kỹ thuật viên. Nếu khách A đến quá trễ và việc sửa sẽ lấn nhiều sang giờ của khách B, kỹ thuật viên không nên bấm bắt đầu cho A. Hệ thống không tự chặn. | Đã chốt | Kỹ thuật viên đánh giá được khối lượng việc thực tế. Giới hạn đã biết: nếu đã bắt đầu A mà B bị chờ đến quá `scheduled_end_at` của B thì B không bắt đầu được nữa; ca trước làm lố giờ cũng vậy. Hệ thống chưa hiển thị lịch kế tiếp cho kỹ thuật viên trước khi bấm. |
| Có cho bắt đầu trước giờ hẹn không? | Không. Khách đến sớm chờ đến giờ hẹn. | Đã chốt | Giờ đã đặt là cam kết phục vụ; đến sớm không được ưu tiên vì khoang và kỹ thuật viên có thể đang dành cho khách khác. Cho bắt đầu sớm khi đang rảnh buộc luồng đặt lịch theo dõi thêm khoảng bận ngoài giờ đã đặt, là phần phức tạp chưa đáng làm; để làm hướng mở rộng. |
| Kỹ thuật viên quên bấm hoàn thành hoặc nghỉ đột xuất thì ai đóng ca? | Admin. Chỉ đóng được ca đã bắt đầu. | Đã chốt | Ca bị bỏ quên giữ khoang, kỹ thuật viên và xe, làm các ca sau không bắt đầu được. Không tự hết hạn vì xe có thể vẫn còn trong khoang. |
| Có theo dõi lúc bắt đầu và hoàn thành thực tế không? | Luồng đặt lịch chính giữ tài nguyên theo khung giờ đã đặt. Nếu còn thời gian, ghi `started_at` khi xe vào khoang và `completed_at` khi nhân viên xác nhận hoàn thành. Theo giả định, xe rời khoang ngay lúc hoàn thành và cả hai tài nguyên được giải phóng. | Tùy thời gian | Giữ nguyên khung giờ hẹn ban đầu. Ví dụ, lịch 09:00–09:45 hoàn thành lúc 09:30 có thể mở lại 15 phút còn dư. Nếu đến 09:50 xe vẫn đang được sửa thì khoang và kỹ thuật viên vẫn bận. |

Ca quá giờ không chặn việc đặt lịch mới (đã chốt, xem `BOOKING-API-VI.md`, khối 4.6). Phần dưới đây là hướng mở rộng.

Nếu triển khai theo dõi giờ thực tế, backend loại khoang và kỹ thuật viên đang phục vụ xe khỏi các lựa chọn cho lịch cần bắt đầu ngay, kể cả khi ca hiện tại đã quá giờ hẹn. Nếu ca quá giờ ảnh hưởng đến lịch đã xác nhận tiếp theo, đánh dấu lịch đó có nguy cơ trễ. Cách đổi tài nguyên tự động vẫn để mở.

### Kiểm thử ưu tiên cho luồng khách hàng tự đặt

Với thời gian có hạn, ưu tiên kiểm thử tích hợp hai tình huống có yêu cầu đồng thời và khung giờ chồng lấn.

- Cùng khoang dịch vụ, khác kỹ thuật viên.
- Cùng kỹ thuật viên, khác khoang dịch vụ.

Với luồng hủy, kiểm thử đặt lịch, hủy trước giờ hẹn, rồi đặt lại đúng khung giờ vừa giải phóng. Kiểm tra lịch đã hủy vẫn tra cứu được.

Ở mỗi tình huống, kiểm tra rằng hai lịch không thể cùng được xác nhận. Kết quả kiểm thử cũng là căn cứ để trình bày cách kiểm chứng thiết kế hoặc phần triển khai do AI hỗ trợ.

Xem thêm [ghi chú thảo luận đề A](DISCUSSION.md#a-the-unified-service-scheduler).
