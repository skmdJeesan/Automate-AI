import React, { useRef, useState } from 'react'
import Header from '@/components/Header'
import ApprovalCard from '@/components/ApprovalCard'
import { ArrowUpIcon, Bot, BotIcon, ChevronDown, ImagePlus, Loader2, MessageCircle, Plus, Trash2, Workflow } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@base-ui/react/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { setSelectedAgent } from '@/redux/agentSlice.js'
import { Link } from 'react-router-dom'
import { agent_resume, chat, chat_with_agent } from '@/features/chat.js'


const gradient_bg = 'radial-gradient(ellipse 80% 60% at 50% 0%, #2b2f3a 0%, #191b21 55%, #121317 100%)'
const hideScrollbar = "[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
const darkPanel = "border border-white/10 bg-white/[0.04] shadow-[0_20px_60px_rgba(0,0,0,0.35), inset_0_1px_0_rgba(255, 255,255,0.06)] backdrop-blur-xl";
const menuContent = "rounded-2xl border border-white/10 bg-[#1d2026]/95 p-1.5 text-zinc-100 shadow-2xl shadow-black/50 backdrop-blur-xl";
const menuItem = "rounded-xl text-zinc-300 focus:bg-white/10 focus:text-white";
const menuSeparator = "bg-white/10";
const iconBtn = "size-9 rounded-xl border border-white/10 bg-white/[0.05] p-0 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer";
const whiteBtn = "rounded-lg border-0 bg-white text-zinc-900 hover:bg-zinc-200 hover: text-zinc-900 flex items-center justify-center cursor-pointer";

const Home = () => {
  const { userData } = useSelector(state => state.user)
  const { agents, selectedAgent } = useSelector(state => state.agent)
  const dispatch = useDispatch()

  const [messages, setMessages] = useState([])
  const [inputMessage, setInputMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)

  const [selectedImage, setSelectedImage] = useState(null) // frontend image
  const [uploadedImage, setUploadedImage] = useState(null) // backend image
  const [imagePreview, setImagePreview] = useState('')
  const [imageUploading, setImageUploading] = useState(false)
  const imageInputRef = useRef(null)

  const [pendingApproval, setPendingApproval] = useState(null)
  const [approvalLoading, setApprovalLoading] = useState(false)

  const handleSelectImage = (e) => {
    const file = e.target.files[0];
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: 'please select a valid image file'
      }])
      return
    }
    setSelectedImage(file)
    setUploadedImage(null)
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImagePreview(URL.createObjectURL(file))
  }

  const clearSelectedImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setSelectedImage(null)
    setUploadedImage(null)
    setImagePreview('')
    if (imageInputRef.current) imageInputRef.current.value = ''
  }

  const handleNewChat = () => {
    if (aiLoading || approvalLoading || imageUploading || pendingApproval) return
    setMessages([])
    setInputMessage('')
    setPendingApproval(null)
    clearSelectedImage()
  }

  const uploadOnCloudinary = async () => {
    if (uploadedImage?.secure_url) return uploadedImage
    if (!selectedImage) return null

    const cloud_name = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME
    const cloud_preset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET

    if (!cloud_name || !cloud_preset) {
      throw new Error('Cloudinary config missing. set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in frontend .env')
    }

    setImageUploading(true)
    try {
      const form_data = new FormData()
      form_data.append('file', selectedImage)
      form_data.append('upload_preset', cloud_preset)
      form_data.append('folder', cloud_name)
      const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud_name}/image/upload`, {
        method: 'POST',
        body: form_data
      })
      const data = await response.json()
      if (!response.ok || !data?.secure_url) {
        throw new Error(data?.error?.message || 'Image upload on cloudinary failed!')
      }
      const image = {
        secure_url: data.secure_url,
        public_id: data.public_id,
        width: data.width,
        height: data.height,
        format: data.format
      }

      setUploadedImage(image)
      return image
    } catch (error) {
      console.error('Cloudinary image upload failed:', error)
      throw error
    } finally {
      setImageUploading(false)
    }
  }

  const createPendingApproval = (res) => {
    const approval_data = res.interrupts[0]?.value
    if (!approval_data) return false

    if (approval_data.type === 'email_approval') {
      setPendingApproval({
        type: 'email',
        email: {
          to: approval_data.email?.to ?? '',
          subject: approval_data.email?.subject ?? '',
          body: approval_data.email?.body ?? '',
        }
      })
      const aiMessage = {
        role: 'assistant',
        text: approval_data.message || 'Something went wrong!'
      }
      setMessages(prevMessages => [...prevMessages, aiMessage])
      return true
    }
    if (approval_data.type === 'create_event_approval') {
      setPendingApproval({
        type: 'calendar',
        event: {
          summary: approval_data.event?.summary ?? '',
          description: approval_data.event?.description ?? '',
          start_time: approval_data.event?.start_time ?? '',
          end_time: approval_data.event?.end_time ?? '',
          timezone: approval_data.event?.timezone ?? 'Asia/Kolkata',
        }
      })
      const aiMessage = {
        role: 'assistant',
        text: approval_data.message || 'Something went wrong!'
      }
      setMessages(prevMessages => [...prevMessages, aiMessage])
      return true
    }
    if (approval_data.type === 'instagram_post_approval') {
      setPendingApproval({
        type: 'instagram',
        post: {
          image_url: approval_data.post?.image_url ?? '',
          caption: approval_data.post?.caption ?? '',
        }
      })
      const aiMessage = {
        role: 'assistant',
        text: approval_data.message || 'Something went wrong!'
      }
      setMessages(prevMessages => [...prevMessages, aiMessage])
      return true
    }

    return false
  }

  const handleApproval = async (approved) => {
    if (!pendingApproval || !selectedAgent || approvalLoading) return

    setApprovalLoading(true)
    try {
      const res = await agent_resume(selectedAgent, approved)
      setPendingApproval(null)

      if (res.interrupted && createPendingApproval(res)) return

      setMessages(prevMessages => [...prevMessages, {
        role: 'assistant',
        text: res?.ai_response || (approved ? 'The action was approved.' : 'The action was rejected.')
      }])
    } catch (error) {
      console.log(error.response?.data?.message || error.message || 'An error occurred while resuming the approval.')
      setMessages(prevMessages => [...prevMessages, {
        role: 'assistant',
        text: 'Sorry, I could not complete the approval.'
      }])
      setPendingApproval(null)
    } finally {
      setApprovalLoading(false)
      setLoading(false)
      setAiLoading(false)
    }
  }

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if ((!inputMessage && !selectedImage) || approvalLoading || pendingApproval) return
    setLoading(true)
    setAiLoading(true)

    const visibleText = inputMessage.trim()
    let msg = visibleText
    if (!visibleText) {
      setLoading(false)
      setAiLoading(false)
      return
    }

    let image = uploadedImage
    if (selectedImage && !image?.secure_url) {
      try {
        image = await uploadOnCloudinary()
      } catch (error) {
        setMessages((prevMessages) => [...prevMessages, {
          role: 'assistant',
          text: error instanceof Error ? `Image upload failed: ${error.message}` : 'Image upload failed.'
        }])
        setLoading(false)
        setAiLoading(false)
        return
      }
    }

    if (image?.secure_url) {
      msg += `\nImage URL: ${image.secure_url}`
    }

    const newMessage = {
      role: 'user',
      text: visibleText,
      imageUrl: image?.secure_url || null
    }

    setMessages((prevMessages) => [...prevMessages, newMessage])
    setInputMessage('')
    setImagePreview('')

    if (!selectedAgent || selectedAgent === '') {
      try {
        const res = await chat(msg)
        const aiMessage = {
          role: 'assistant',
          text: res?.ai_response || 'Sorry, I could not process your request.'
        }
        setMessages(prevMessages => [...prevMessages, aiMessage])
        setLoading(false)
        setAiLoading(false)
      } catch (error) {
        console.log(error.response?.data?.message || error.message || 'An error occurred while processing your request.')
        const aiMessage = {
          role: 'assistant',
          text: 'Sorry, I could not process your request.'
        }
        setMessages(prevMessages => [...prevMessages, aiMessage])
        setLoading(false)
        setAiLoading(false)
      }
    } else {
      try {
        const res = await chat_with_agent(msg, selectedAgent)
        if (res.interrupted && createPendingApproval(res)) {
          return
        }
        const aiMessage = {
          role: 'assistant',
          text: res?.ai_response || 'Sorry, I could not process your request.'
        }
        setMessages(prevMessages => [...prevMessages, aiMessage])
        setLoading(false)
        setAiLoading(false)
      } catch (error) {
        console.log(error.response?.data?.message || error.message || 'An error occurred while processing your request.')
        const aiMessage = {
          role: 'assistant',
          text: 'Sorry, I could not process your request.'
        }
        setMessages(prevMessages => [...prevMessages, aiMessage])
        setLoading(false)
        setAiLoading(false)
      }
    }
  }

  return (
    <div
      className='relative min-h-screen w-full flex flex-col overflow-hidden text-white'
      style={{ background: gradient_bg }}
    >
      <div className="relative z-10 flex flex-col flex-1 min-h-0">
        <Header />
        <main classsName='flex min-h-0 flex-1 flex-col'>
          <section className='flex flex-1 flex-col justify-between h-[90vh]'>
            <div className={`h-full flex-1 overflow-y-auto ${hideScrollbar}`}>
              <div className="mx-auto flex h-full w-full max-w-[800px] flex-col gap-5 px-4 py-8 sm:px-6">
                {messages.length === 0 && (
                  <div className="flex flex-1 flex-col items-center justify-center pb-8 text-center">
                    <div className="mb-7 grid size-14 place-items-center rounded-2xl bg-white text-zinc-900">
                      <Workflow size={26} />
                    </div>
                    <p className="text-base text-violet-300/80">Hi, {userData?.name}</p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                      Can I help you with anything?
                    </h1>
                    <p className="mt-4 max-w-sm text-xs leading-5 text-zinc-500">
                      Ask questions, automate tasks, or upload an image to prepare an Instagram post.
                    </p>
                  </div>
                )}
                {(messages.length > 0 || aiLoading) && (
                  <div className="flex flex-1 flex-col gap-6">
                    {messages.map((message, index) => (
                      <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        {message.role === 'user'
                          ? <div className="flex gap-3 items-start">
                              <div className="max-w-[90%] rounded-2xl bg-white/90 px-2 py-0.5 text-zinc-800">
                                {message.imageUrl && (
                                  <img src={message.imageUrl} alt="Attached to message" className="mb-2 max-h-64 max-w-full rounded-xl object-contain" />
                                )}
                                <p className="whitespace-pre-wrap">{message.text}</p>
                              </div>
                              <div className="h-7 w-7 rounded-md flex items-center justify-center overflow-hidden">
                                <img src={userData?.profile} alt="profile" className="w-full h-full object-cover" />
                              </div>
                            </div>
                          :
                          <div className="flex gap-3 items-start w-[90%]">
                            <div className="h-7 w-7 bg-white rounded-md flex items-center justify-center shrink-0">
                              <BotIcon size={15} className="text-zinc-500" />
                            </div>
                            <p className="whitespace-pre-wrap text-slate-300">{message.text}</p>
                          </div>
                        }

                      </div>
                    ))}
                    {aiLoading && <div className='flex items-center gap-3'>
                      <div className="grid size-8 place-items-center rounded-lg bg-white text-zinc-900">
                        <BotIcon size={15} className='animate-pulse' />
                      </div>
                      <div className="text-base font-medium text-zinc-400">
                        {imageUploading ? 'Uploading image to Cloudinary...' : `${selectedAgent || 'Automate AI'} is thinking...`}
                      </div>
                    </div>}
                  </div>
                )}
                <ApprovalCard
                  pendingApproval={pendingApproval}
                  approvalLoading={approvalLoading}
                  onApproval={handleApproval}
                />
              </div>
            </div>

            <div className="z-20 w-full shrink-0 px-3 pb-3 pt-2 sm:px-5 sm:pb-4">
              <form onSubmit={handleSendMessage} className={`mx-auto w-full max-w-3xl rounded-2xl p-3 transition-colors focus-within:border-white/25 ${darkPanel}`}>
                {imagePreview && (
                  <div className="mb-2 flex items-start gap-2 rounded-xl border border-white/10 bg-black/20 p-2">
                    <img src={imagePreview} alt="Selected upload preview" className="size-20 rounded-lg object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-zinc-300">{selectedImage?.name}</p>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        {uploadedImage ? "Uploaded to Cloudinary" : "Will upload to Cloudinary when sent"}
                      </p>
                      <Button type="button" variant="ghost" size="icon" aria-label="Remove image" onClick={clearSelectedImage} className="size-8 text-zinc-400 hover:text-red-400 cursor-pointer"><Trash2 size={15} /></Button>
                    </div>
                  </div>
                )}
                <Textarea
                  value={inputMessage} onChange={(e) => setInputMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                  rows={2} name="message" id="message"
                  placeholder="Ask me anything..."
                  className={`min-h-15 resize-none border-0 bg-transparent px-2 py-1.5 text-sm text-white shadow-none placeholder:text-zinc-500 focus-visible:ring-0 ${hideScrollbar}`}
                />
                <div className="flex items-center justify-between gap-3 pt-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Button
                      onClick={() => imageInputRef.current.click()}
                      type='button'
                      variant='ghost'
                      aria-label='Attach Image'
                      title='Attach Image'
                      className='size-8 rounded-lg text-zinc-300 bg-white/10 hover:bg-white/20 hover:text-white flex items-center justify-center cursor-pointer'
                    >
                      <input type="file" hidden ref={imageInputRef} onChange={(e) => handleSelectImage(e)} />
                      <ImagePlus size={16} />
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button
                          type="button"
                          variant="ghost"
                          className="h-8 flex items-center max-w-48 gap-1.5 cursor-pointer rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"
                        />}
                      >
                        <Bot size={16} />
                        <span className="truncate mt-1">{selectedAgent || "Agent Not Selected"}</span>
                        <ChevronDown size={16} className="text-zinc-400 mt-1" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" side="top" className={`mb-2 w-60 ${menuContent}`}>
                        {!agents && <DropdownMenuItem className={menuItem}>No Agent Found</DropdownMenuItem>}
                        {agents?.map((agent, index) => (
                          <DropdownMenuItem key={index} onClick={(e) => {
                            e.preventDefault()
                            dispatch(setSelectedAgent(agent.name))
                          }}
                            className={`cursor-pointer p-1 ${selectedAgent === agent.name ? 'bg-white/10 text-white' : ''}`}
                          >
                            {agent?.name}
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator className={`${menuSeparator}`} />
                        <DropdownMenuItem asChild>
                          <Link to={"/agent/new"} className="flex items-center gap-2 text-white cursor-pointer p-1">
                            <Plus size={15} /> Create New Agent
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <div onClick={(e) => {
                            e.preventDefault()
                            dispatch(setSelectedAgent(''))
                          }} className="flex items-center gap-2 text-white cursor-pointer p-1">
                            <MessageCircle size={15} /> Temporary Chat
                          </div>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className='flex items-center gap-2'>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={aiLoading || approvalLoading || imageUploading || pendingApproval}
                      onClick={handleNewChat}
                      className="cursor-pointer h-8 rounded-lg px-3 text-xs text-zinc-400 bg-white/10 hover:bg-white/20 hover:text-white"
                    >
                      New Chat
                    </Button>
                    <Button
                      type="submit"
                      size="icon"
                      aria-label="Send message"
                      disabled={aiLoading || imageUploading || approvalLoading}
                      className={`size-8 shrink-0 ${whiteBtn} disabled:bg-white/10 disabled:text-zinc-500`}
                    >
                      <ArrowUpIcon size={16} />
                    </Button>
                  </div>
                </div>
              </form>
            </div>
          </section>
        </main>
      </div>
    </div>
  )
}

export default Home