import api from "@/lib/api.js"

export const connect_google = async () => {
  const {data} = await api.get(`/api/integrations/google/connect`)
  return data
}

export const connect_instagram = async () => {
  const {data} = await api.get(`/api/integrations/instagram/connect`)
  return data
}

export const disconnect_google = async () => {
  const {data} = await api.get(`/api/integrations/google/disconnect`)
  return data
}

export const disconnect_instagram = async () => {
  const {data} = await api.get(`/api/integrations/instagram/disconnect`)
  return data
}

export const get_all_integrations = async () => {
  const {data} = await api.get(`/api/integrations/get-all`)
  return data
}