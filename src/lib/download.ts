import type { AxiosResponse } from 'axios'

/** Galat dari permintaan blob juga datang sebagai blob; buka dulu supaya pesannya terbaca. */
async function readableError(caught: unknown) {
  const response = (caught as { response?: { data?: unknown } }).response
  if (response?.data instanceof Blob) {
    try { response.data = JSON.parse(await response.data.text()) } catch { response.data = undefined }
  }
  return caught
}

export async function downloadBlob(request: () => Promise<AxiosResponse<Blob>>, filename: string) {
  let response: AxiosResponse<Blob>
  try { response = await request() } catch (caught) { throw await readableError(caught) }
  const url = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
