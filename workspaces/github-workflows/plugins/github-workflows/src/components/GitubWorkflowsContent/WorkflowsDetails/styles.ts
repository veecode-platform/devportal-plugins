import { Theme } from '@mui/material/styles';
import { makeStyles } from "@mui/styles";

export const useWorkflowDetailsStyles = makeStyles((theme: Theme) => ({
    root:{
      margin: theme?.spacing?.(2) ?? '16px'
    },
    container:{
      padding: '1rem',
      [theme?.breakpoints?.up('md') ?? '@media (min-width:900px)']: {
        backgroundColor: theme?.palette?.background?.paper ?? '#fff'
       },
       [theme?.breakpoints?.down('md') ?? '@media (max-width:899.95px)']: {
        minWidth:'500px'
       }
    },
    workflowDetailsNavbar:{
      padding: '.5rem 1rem',
    },
    itemContent:{
      width: '100%',
      [theme?.breakpoints?.down('md') ?? '@media (max-width:899.95px)']: {
        width: 'auto',
        margin: '1rem'
       }
    },
    itemWrapper:{
      flexDirection: 'column',
      justifyContent: 'flex-start',
      alignItems: 'center',
    },
    workflowInfo:{
      display:'flex',
      alignItems: 'center',
      justifyContent: 'flex-start',
      marginTop: '.3rem',
      gap: '.5rem'
    },
    avatarImg:{
      objectFit:'cover',
      width: '42px',
      height: 'auto',
      borderRadius:'50%'
    },
    statusWrapper:{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '.5rem'
    },
    link:{
      color: theme?.palette?.primary?.main ?? '#1976d2',
      textAlign: 'center',
      '&:hover':{
        color: theme?.palette?.primary?.dark ?? '#1565c0'
      }
    },
    footer:{
      width: 'auto',
      background: theme?.palette?.background?.paper ?? '#fff',
      padding: '1rem 0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: '1rem'
    },
    jobsSection:{
      marginTop: '1.5rem',
      padding: '1.5rem',
      backgroundColor: theme?.palette?.background?.default ?? '#fff'
    },
    jobsContent:{
      width: '100%',
      display: 'flex',
      margin: '10rem 1rem',
      gap: '2rem',
    },
    jobItem:{
      width: '350px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: '#0611182d',
      backdropFilter: 'blur(13.5px)',
      '-webkit-backdrop-filter':'blur(13.5px)',
      padding: '1rem',
      borderRadius: '10px',
      border: `1px solid ${theme?.palette?.background?.paper ?? '#fff'}`,
      cursor: 'pointer'
    },
    jobDuration:{
      justifySelf: 'flex-end',
      width: '40%'
    }
}))