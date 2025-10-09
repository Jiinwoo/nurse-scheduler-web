import {Box, Flex, Icon, Text} from "@chakra-ui/react"
import {useQueryClient} from "@tanstack/react-query"
import {Link as RouterLink} from "@tanstack/react-router"
import { FiBriefcase, FiHome, FiSettings, FiUsers, FiCalendar, FiPlus, FiHeart, FiClock } from "react-icons/fi"
import type {IconType} from "react-icons/lib"

import type {UserPublic} from "@/client"

const items = [
    {icon: FiHome, title: "Dashboard", path: "/"},
    {icon: FiUsers, title: "간호사 관리", path: "/nurses"},
    {icon: FiPlus, title: "스케줄 생성", path: "/schedule-generator"},
    {icon: FiCalendar, title: "스케줄 목록", path: "/schedules"},
    {icon: FiHeart, title: "희망근무 설정", path: "/shift-requests"},
    {icon: FiClock, title: "이전달 근무", path: "/previous-shifts"},
    {icon: FiBriefcase, title: "Items", path: "/items"},
    {icon: FiSettings, title: "User Settings", path: "/settings"},
]

interface SidebarItemsProps {
    onClose?: () => void
}

interface Item {
    icon: IconType
    title: string
    path: string
}

const SidebarItems = ({onClose}: SidebarItemsProps) => {
    const queryClient = useQueryClient()
    const currentUser = queryClient.getQueryData<UserPublic>(["currentUser"])

    const finalItems: Item[] = currentUser?.is_superuser
        ? [...items, {icon: FiUsers, title: "Admin", path: "/admin"}]
        : items

    const listItems = finalItems.map(({icon, title, path}) => (
        <RouterLink key={title} to={path} onClick={onClose}>
            <Flex
                gap={4}
                px={4}
                py={2}
                _hover={{
                    background: "gray.subtle",
                }}
                alignItems="center"
                fontSize="sm"
            >
                <Icon as={icon} alignSelf="center"/>
                <Text ml={2}>{title}</Text>
            </Flex>
        </RouterLink>
    ))

    return (
        <>
            <Text fontSize="xs" px={4} py={2} fontWeight="bold">
                Menu
            </Text>
            <Box>{listItems}</Box>
        </>
    )
}

export default SidebarItems
