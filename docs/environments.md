# Môi trường dev và prod (FE)

| | dev | prod |
|---|---|---|
| Nhánh | `dev` | `main` |
| Deploy | tự động khi merge vào `dev` | tự động khi merge vào `main`, qua GitHub environment `prod` (người duyệt) |
| AWS | account dev | account riêng (cấu hình ở repo `infra`) |
| API | `/api` cùng domain | `/api` cùng domain |

## Một bản build, hai môi trường
Bản build không chứa địa chỉ API riêng của môi trường nào: `VITE_API_BASE_URL=/api` là đường dẫn cùng origin, CloudFront của từng môi trường chuyển `/api` về backend của chính nó. Vì vậy cùng một cấu hình build chạy được ở dev và prod, và không cần build lại khi sang prod.

CI chạy `npm run check:env` (scripts/check-build-env.mjs) trước khi build và **fail** nếu `VITE_API_BASE_URL` trống hoặc là địa chỉ tuyệt đối (`http://localhost:3000`, `https://api.dev...`, `//...`), hay thiếu `VITE_APP_NAME`. Khi cần địa chỉ API khác thì phải đổi hạ tầng (CloudFront/domain), không đưa vào bản build.

Chạy local: `.env` giữ `VITE_API_BASE_URL=/api`, Vite dev server proxy về backend local.

## Quy trình phát hành
1. Nhánh con, PR vào `dev`, CI xanh mới merge. Merge tự deploy lên dev.
2. Kiểm thử trên dev.
3. PR `dev` vào `main`. Merge deploy lên prod sau khi người được chỉ định duyệt ở GitHub environment `prod`.
4. Hotfix: nhánh từ `main`, PR vào `main`, sau đó merge ngược `main` vào `dev`.
5. Quay lui: chạy lại workflow Deploy trên commit trước (artifact build theo commit).

## Thiết lập một lần (ngoài code)
- GitHub environment `prod` của repo này: required reviewers, chỉ cho nhánh `main`, variables `AWS_ROLE_ARN`, `AWS_REGION`, `DEPLOYMENT_CONFIG_PARAMETER` theo output Terraform của account prod.
- Bảo vệ nhánh `main` như `dev` (PR, review, CI xanh).
- Workflow deploy kiểm tra account, region và environment khớp với `TARGET_ENV` trước khi đẩy file, nên cấu hình sai sẽ dừng thay vì deploy nhầm.
