import { useQuery } from '@tanstack/react-query'
import { usePlatform } from './Platform'
import { useSession } from './Session'

export function useCollection<T>(path: string) {
  const { request } = useSession()
  const { platform } = usePlatform()
  return useQuery({
    queryKey: [path, platform.id],
    queryFn: () => request<T[]>(`${path}?platformId=${encodeURIComponent(platform.id)}`),
  })
}
