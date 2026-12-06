const ONE_TIME = /([?&](?:token|grant|code|key)=)[^&#]*/gi

export const loggedUrl = (raw: string) => raw.replace(ONE_TIME, "$1...")
