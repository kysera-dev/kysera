---
title: "Phát hành Kysera"
description: "Chuẩn bị một lô phát hành Kysera đã gắn tag, yêu cầu CI thành công và xác minh registry cùng GitHub Release thông qua Xec."
slug: "/vi/docs/guides/releasing"
locale: "vi"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Phát hành Kysera {#releasing-kysera}

Kysera xuất bản các thư viện của mình và `@kysera/cli` cùng một lúc. Một phiên bản,
một commit và một bộ tệp lưu trữ sẽ định danh cho bản phát hành. Hãy giữ các
tệp lưu trữ đó cho đến khi Xec xác nhận cả registry lẫn GitHub.

## Điều kiện tiên quyết {#private-registry-release}

Làm việc trên bản checkout sạch của nhánh `main` với đầy đủ lịch sử Git, Node.js
22.18 trở lên, phiên bản pnpm được ghim trong `package.json`, npm và `tar`.
Kiểm tra để chắc chắn rằng `origin` trỏ tới repository của Kysera và bạn có quyền push
nhánh cũng như tag. Xác thực `gh` với quyền đọc các lượt chạy workflow
và tạo bản phát hành.

Đặt `VERSION` thành phiên bản ổn định theo định dạng `MAJOR.MINOR.PATCH` không có
tiền tố `v`. Sử dụng trình điều khiển Omnitron cục bộ để xuất bản, bên ngoài
CI. [Cài đặt gói](/vi/docs/getting-started#prerequisites) và
xác minh registry sử dụng quyền truy cập công khai.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Kiểm tra danh mục cho toàn bộ 13 thư viện và CLI. Xem lại từng kết quả
`--dry-run` trước khi dùng `--yes`. Bản xem trước chỉ kiểm tra kế hoạch cục bộ.
Nó không thực hiện thay đổi nào và không thể xác nhận tag từ xa, CI, nội dung registry
hay GitHub Release.

## Phát hành với thay đổi Git từ xa {#release-with-remote-git-changes}

**1. Chuẩn bị cục bộ.** Hãy commit các thay đổi dự kiến và ghi chú phát hành
trước khi bắt đầu. Xec sẽ commit các thay đổi phiên bản, xác thực snapshot sạch
và tạo tag phát hành cục bộ sau khi các tệp lưu trữ vượt qua bước xác minh.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Xem lại commit, tag `v$VERSION` và `release.json` trong
`.release-artifacts/<version>/<commit>/`. Sao lưu thư mục đó cùng với
các tệp lưu trữ. Giữ bản checkout sạch và đang ở đúng commit phát hành.

**2. Push commit và tag đã xem xét.** Ở yên trên nhánh `main`. Xec đẩy
nhánh và tag đã chọn lên `origin` một cách nguyên tử (atomically). Bước này không xuất bản
gói cũng như không tạo GitHub Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Chờ lượt chạy `push` mới nhất của `.github/workflows/ci.yml` trên nhánh `main`
tại đúng commit đó thành công. Một lượt kiểm tra pull request, một bản build tag hoặc
một lượt chạy thành công ở commit khác đều không đáp ứng được yêu cầu này.

**3. Xuất bản và xác minh cả hai đích.** Sử dụng bản checkout ban đầu
và các tệp lưu trữ đã lưu.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Kiểm tra JSON cuối cùng để xác nhận đúng phiên bản và commit đã xem xét, số lượng
gói dự kiến, `sources` chứa `registry` và `github`, cùng với
URL của GitHub Release. Chỉ riêng việc push tag thành công sẽ khiến bản phát hành
chưa hoàn tất.

## Ranh giới phát hành {#release-boundaries}

- **Chuẩn bị.** Lệnh `workspaceRelease` dùng chung cập nhật các phiên bản
  gói công khai và hoàn thiện các mục changelog phù hợp. Lệnh này sử dụng
  frozen lockfile cho workspace và một bản sao cô lập của
  commit. Lệnh `xec run release:check` của Kysera chạy
  `pnpm -r --include-workspace-root rebuild --pending`, build bằng Turbo,
  kiểm tra bảo mật các phiên bản đã khóa, kiểm tra các ví dụ trong README và chạy test gói
  với tối đa hai tác vụ Turbo song song.
  Bước kiểm tra bảo mật có liên hệ với OSV. Cờ tùy chọn `--offline` trên `--prepare`
  giới hạn việc cài đặt pnpm trong kho lưu trữ cục bộ.
- **Kiểm định CLI.** Xec kiểm tra các tệp đã đóng gói. Một consumer cô lập sẽ
  giải nén CLI ứng viên, chạy tệp thực thi của nó với `--version`,
  import API công khai và kiểm tra cấu hình cũng như kiểu seed dựa trên
  các tệp khai báo đã đóng gói. Nếu kiểm tra thất bại, tag cục bộ sẽ bị chặn.
- **Xuất bản.** Xec so sánh các đối tượng tag cục bộ, từ xa và trên GitHub,
  kiểm tra repository cùng mọi bản phát hành hiện có, rồi yêu cầu CI
  thành công. Chỉ những lượt tải lên còn thiếu mới cần phiên làm việc của nhà xuất bản. Xec xác minh
  siêu dữ liệu, kênh phân phối và SHA-512 của các bản tải xuống công khai mới
  cho toàn bộ lô. Thẻ `latest` mới hơn sẽ được giữ nguyên.
- **GitHub.** Sau khi xác minh registry, Xec tạo bản phát hành còn thiếu
  và đọc lại để kiểm tra tag, URL, trạng thái xuất bản, loại
  phát hành và ghi chú. Bản nháp hiện có hoặc nội dung khác biệt cần được xem xét.
  Xec giữ nguyên không đụng vào.

Ghi chú trên GitHub bao gồm danh sách gói và lịch sử đã commit. Để chỉ mô tả
các thay đổi kể từ một commit tổ tiên đã xuất bản và được xác minh, hãy thêm `--notes-from`
với ID commit đầy đủ viết thường vào cả hai lệnh phát hành. Sử dụng cùng một
commit gốc cho mọi lần thử lại và khôi phục GitHub.

GitHub Release ổn định mới nhất sẽ kích hoạt một lượt triển khai Pages riêng.
Xác nhận job **verify** trong lượt chạy **Deploy Documentation** trên nhánh `main`
và mở URL Pages của nó. Để thử lại hoặc đưa vào các thay đổi tài liệu, hãy làm theo
[hướng dẫn xuất bản trang web](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Để build image CLI, hãy kích hoạt thủ công `cli-image.yml`
trên tag phát hành ổn định `v$VERSION`. Workflow này sẽ kiểm tra bản phát hành đã xuất bản
và manifest của CLI, sau đó push `ghcr.io/kysera-dev/cli:$VERSION`
mà không tạo thêm GitHub Release nào khác.

## Khôi phục bản phát hành dang dở {#recover-a-partial-release}

Trước tiên hãy xác định bước nào đã hoàn tất. Bảo toàn `release.json`, đúng
các tệp lưu trữ và mọi biên nhận `publication.jsonl`. Không bao giờ di chuyển một tag
đã xuất bản hoặc thay thế một phiên bản đã xuất bản.

| Kết quả biết được gần nhất | Hành động tiếp theo |
| --- | --- |
| Bước chuẩn bị thất bại trước khi gắn tag | Kiểm tra commit cục bộ và bước kiểm tra thất bại đầu tiên. Khắc phục nguyên nhân và xem xét lại bước chuẩn bị. |
| Kết quả push không rõ ràng | So sánh nhánh và tag với `origin`. Lặp lại `--push` trên cùng commit đó nếu cần. |
| CI đang chờ hoặc thất bại | Chờ một lượt chạy push thành công trên đúng commit đó. Bất kỳ thay đổi mã nguồn nào đều cần một ứng viên mới. |
| Yêu cầu tải lên hoặc GitHub bị mất phản hồi | Lặp lại cùng thao tác `--ship --managed-registry`. `--resume --managed-registry` cũng chọn cùng đường dẫn đó. |
| Tệp lưu trữ đã lưu bị thiếu hoặc mã băm khác biệt | Khôi phục lô ban đầu từ bản sao lưu. Nếu các byte đã xuất bản xung đột, hãy dừng lại và điều tra trước khi chọn phiên bản mới. |

Các lượt tải lên hiển thị độc lập với nhau. Khi thử lại, Xec kiểm tra các gói hiện có
và các lượt tải lên đã ghi nhận trước khi gửi những gói còn thiếu. Nếu registry
vẫn đang lập chỉ mục một lượt tải lên, hãy giữ lại biên nhận của nó và thử xác minh lại sau.

**Chỉ khôi phục GitHub.** Sử dụng cách này khi tag từ xa đã tồn tại và toàn bộ
tập gói đã được xuất bản. Xem lại kế hoạch cục bộ trước.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

Lệnh đã xác nhận có thể tạo một GitHub Release còn thiếu. Nó kiểm tra lại
lô đã xuất bản một cách ẩn danh mà không cần tải lên, yêu cầu phiên làm việc
của nhà xuất bản, di chuyển tag hay đòi hỏi một lượt chạy CI mới. Nếu thiếu gói, quá trình khôi phục
sẽ bị chặn. Hãy dùng luồng phát hành thông thường để hoàn tất lượt tải lên chưa xong.

Để khôi phục bản phát hành cũ hơn từ bộ công cụ mới hơn, hãy thêm
`--workspace /path/to/clean-tagged-checkout` vào cả hai lệnh chỉ khôi phục GitHub.
Bản checkout lịch sử phải chứa tag, commit và lô đã lưu
ban đầu. Tùy chọn này chỉ áp dụng cho `--github-only`.

## Xác minh bộ công cụ {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

Các kiểm tra cục bộ bao phủ các lệnh của dự án và các ví dụ trong README. Nhóm
kiểm thử cũng chạy bộ test của workspace. Đối với môi trường tích hợp
riêng biệt, xem [kiểm thử trên nhiều cơ sở dữ liệu](/vi/docs/guides/multi-database#testing-across-databases).
